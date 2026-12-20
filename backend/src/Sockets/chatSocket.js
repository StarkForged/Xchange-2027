const jwt          = require('jsonwebtoken')
const mongoose     = require('mongoose')
const Chat         = require('../Models/Chat')
const Message      = require('../Models/Message')
const Notification = require('../Models/Notification')
const User         = require('../Models/User')

// ─────────────────────────────────────────────────────────────────────────────
// Real-time chat.
//
// Security model (every rule enforced here, never trusted from the client):
//   • A socket must present a valid JWT (handshake `auth.token`) — the same
//     token the REST API uses. Suspended/banned users and tokens issued before
//     a password change are refused.
//   • The acting user is always the authenticated one: client-supplied
//     senderId / userId fields are ignored.
//   • Messages go only to the chat's participants (their personal
//     `user:<id>` rooms), never to a per-listing room, so buyers who message
//     the same seller about the same listing can't see each other's
//     conversations. Typing indicators use per-chat rooms (`chat:<chatId>`)
//     that a socket may join only for chats it takes part in.
//
// Event names and payload shapes are unchanged, so existing clients keep
// working once they send their token.
// ─────────────────────────────────────────────────────────────────────────────

const MAX_MESSAGE_LENGTH = 2000

const isId = (v) => typeof v === 'string' && mongoose.Types.ObjectId.isValid(v)
const chatRoom = (chatId) => `chat:${chatId}`
// Every socket of a user joins their personal room, so messages reach them
// even for a chat created after they opened the page.
const userRoom = (id) => `user:${id}`
const participantRooms = (chat) => chat.participants.map((p) => userRoom(p))

// userId → number of open sockets (several tabs count once for presence)
const onlineCounts = new Map()

async function authenticate(socket, next) {
  try {
    const token = socket.handshake.auth?.token
    if (!token || typeof token !== 'string') return next(new Error('unauthorized'))
    const decoded = jwt.verify(token, process.env.JWT_SECRET)
    const user = await User.findById(decoded.id).select('accountStatus passwordChangedAt role name')
    if (!user) return next(new Error('unauthorized'))
    if (user.accountStatus === 'suspended' || user.accountStatus === 'banned') return next(new Error('forbidden'))
    if (user.tokenIssuedBeforePasswordChange(decoded.iat)) return next(new Error('unauthorized'))
    socket.data.userId = String(user._id)
    next()
  } catch {
    next(new Error('unauthorized'))
  }
}

/** Chats of `listingId` (or the single `chatId`) that this user takes part in. */
async function participantChats(userId, { listingId, chatId }) {
  if (isId(chatId)) {
    const chat = await Chat.findOne({ _id: chatId, participants: userId }).select('_id listing participants').lean()
    return chat ? [chat] : []
  }
  if (isId(listingId)) {
    return Chat.find({ listing: listingId, participants: userId }).select('_id listing participants').lean()
  }
  return []
}

// If the deleted message is the chat's sidebar preview, blank it too —
// otherwise the conversation list keeps showing the deleted text.
const markPreviewDeleted = (message) => Chat.updateOne(
  { _id: message.chat, 'lastMessage.sender': message.sender, 'lastMessage.createdAt': message.createdAt },
  { $set: { 'lastMessage.text': 'This message was deleted' } }
).catch(() => {})

const registerChatSocket = (io) => {
  io.use(authenticate)

  io.on('connection', (socket) => {
    const userId = socket.data.userId
    // listingId → Set(chatId) joined by this socket, so listing-scoped events
    // (typing, leave) reach only this user's own chats.
    const joined = new Map()
    socket.join(userRoom(userId))

    const count = (onlineCounts.get(userId) || 0) + 1
    onlineCounts.set(userId, count)
    if (count === 1) io.emit('user_online', userId)

    // Kept for backwards compatibility — identity now comes from the token.
    socket.on('register', () => {})

    socket.on('join_chat', async ({ listingId, chatId } = {}) => {
      try {
        const chats = await participantChats(userId, { listingId, chatId })
        for (const c of chats) {
          const key = String(c.listing)
          if (!joined.has(key)) joined.set(key, new Set())
          joined.get(key).add(String(c._id))
          socket.join(chatRoom(c._id))
        }
      } catch (err) {
        console.error('[socket] join_chat failed:', err.message)
      }
    })

    socket.on('leave_chat', ({ listingId } = {}) => {
      const key = String(listingId)
      for (const id of joined.get(key) || []) socket.leave(chatRoom(id))
      joined.delete(key)
    })

    // 1. Verify the sender takes part in the chat
    // 2. Persist, update lastMessage, ack the sender with the real id
    // 3. Broadcast to the chat's room only, and notify the other participant
    socket.on('send_message', async ({ listingId, chatId, message } = {}) => {
      const text = typeof message?.text === 'string' ? message.text.trim() : ''
      const tempId = typeof message?.id === 'string' ? message.id : `msg_${Date.now()}`
      if (!isId(chatId) || !text) return
      if (text.length > MAX_MESSAGE_LENGTH) {
        socket.emit('message_error', { tempId, message: `Messages can be at most ${MAX_MESSAGE_LENGTH} characters.` })
        return
      }

      try {
        const chat = await Chat.findOne({ _id: chatId, participants: userId }).select('_id listing participants').lean()
        if (!chat) {
          socket.emit('message_error', { tempId, message: 'You are not part of this conversation.' })
          return
        }

        const saved = await Message.create({ chat: chat._id, sender: userId, text })
        await Chat.updateOne(
          { _id: chat._id },
          { lastMessage: { text, sender: userId, createdAt: saved.createdAt } }
        )

        // Track last-active time for ghost-seller detection (non-blocking)
        User.updateOne({ _id: userId }, { 'sellerMetrics.lastActiveAt': saved.createdAt }).catch(() => {})

        const normalised = {
          id:        String(saved._id),
          senderId:  userId,
          text,
          timestamp: saved.createdAt.toISOString(),
          isDeleted: false,
          chatId:    String(chat._id),
          // Clients use listingId to drop messages for a chat they've left.
          listingId: String(chat.listing ?? listingId),
        }

        socket.emit('message_sent', { tempId, realId: normalised.id, timestamp: normalised.timestamp })
        // Make sure the sender's socket is in the chat room (typing, brand-new chat)
        socket.join(chatRoom(chat._id))
        // Both participants' sockets (incl. the sender's other tabs), not this one
        socket.to(participantRooms(chat)).emit('receive_message', normalised)

        const receiverId = chat.participants.find((p) => String(p) !== userId)
        if (receiverId) {
          const preview = text.length > 80 ? text.substring(0, 80) + '…' : text
          Notification.create({
            user:    receiverId,
            type:    'message',
            title:   'New Message',
            message: preview,
            link:    `/chat/${chat.listing}`,
          }).catch(() => {})
        }
      } catch (err) {
        console.error('[socket] message persist failed:', err.message)
        socket.emit('message_error', { tempId, message: 'Message could not be sent. Please try again.' })
      }
    })

    // Soft-delete — only the sender may delete, and only in their own chat
    socket.on('delete_message', async ({ messageId, chatId } = {}) => {
      if (!isId(messageId) || !isId(chatId)) return
      try {
        const chat = await Chat.findOne({ _id: chatId, participants: userId }).select('participants').lean()
        if (!chat) return
        const message = await Message.findOne({ _id: messageId, chat: chatId })
        if (!message || message.isDeleted) return
        if (String(message.sender) !== userId) return

        message.isDeleted = true
        message.deletedAt = new Date()
        message.text      = 'This message was deleted'
        await message.save()
        await markPreviewDeleted(message)

        io.to(participantRooms(chat)).emit('message_deleted', { messageId: String(message._id), chatId: String(chatId) })
      } catch (err) {
        console.error('[socket] delete_message failed:', err.message)
      }
    })

    // Typing indicators — sent to this user's own chats for the listing only
    const relayTyping = (event) => ({ listingId, chatId } = {}) => {
      const ids = isId(chatId) && [...(joined.get(String(listingId)) || [])].includes(chatId)
        ? [chatId]
        : [...(joined.get(String(listingId)) || [])]
      for (const id of ids) socket.to(chatRoom(id)).emit(event, userId)
    }
    socket.on('typing',      relayTyping('user_typing'))
    socket.on('stop_typing', relayTyping('user_stop_typing'))

    socket.on('disconnect', () => {
      const left = (onlineCounts.get(userId) || 1) - 1
      if (left <= 0) {
        onlineCounts.delete(userId)
        io.emit('user_offline', userId)
      } else {
        onlineCounts.set(userId, left)
      }
    })
  })
}

module.exports = { registerChatSocket }

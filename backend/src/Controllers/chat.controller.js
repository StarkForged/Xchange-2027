const Chat    = require('../Models/Chat')
const Message = require('../Models/Message')
const Listing = require('../Models/Listing')
const ApiError = require('../Utils/ApiError')

// POST /api/chats — atomic upsert: one document per (buyer + seller + listing)
exports.getOrCreateChat = async (req, res, next) => {
  try {
    const { listingId } = req.body
    if (!listingId) throw new ApiError(400, 'listingId is required')

    const listing = await Listing.findById(listingId).lean()
    if (!listing) throw new ApiError(404, 'Listing not found')

    const sellerId = String(listing.seller)
    const buyerId  = String(req.user._id)

    // If the seller opens their own listing's chat (e.g. via notification link),
    // find the most recent conversation they participate in for this listing.
    if (sellerId === buyerId) {
      const sellerChat = await Chat.findOne({ listing: listingId, participants: req.user._id })
        .sort({ updatedAt: -1 })
        .populate('participants', 'name _id')
      if (sellerChat) return res.json({ chat: sellerChat })
      throw new ApiError(400, 'No buyer conversations found for this listing')
    }

    // Stable key: listingId + sorted participant IDs — order-independent
    const chatKey = String(listingId) + ':' + [buyerId, sellerId].sort().join(':')

    // Existing participants can always re-open their chat regardless of listing status.
    // Only block NEW chat creation for sold/paused listings.
    const existing = await Chat.findOne({ chatKey }).populate('participants', 'name _id')
    if (existing) return res.json({ chat: existing })

    if (listing.status === 'sold') {
      throw new ApiError(400, 'This item is no longer available')
    }
    if (listing.status === 'paused') {
      throw new ApiError(400, 'This listing is currently paused')
    }
    // Moderated listings are invisible to buyers; don't let a direct API call
    // open a fresh conversation on one.
    if (listing.status === 'removed' || listing.isHidden) {
      throw new ApiError(404, 'Listing not found')
    }

    // Atomic: find-or-create in one round trip using the unique chatKey
    const chat = await Chat.findOneAndUpdate(
      { chatKey },
      { $setOnInsert: { listing: listingId, participants: [buyerId, sellerId], chatKey } },
      { upsert: true, returnDocument: 'after' }
    ).populate('participants', 'name _id')

    res.json({ chat })
  } catch (err) {
    next(err)
  }
}

// GET /api/chats — all chats the logged-in user participates in
exports.getChats = async (req, res, next) => {
  try {
    const chats = await Chat.find({ participants: req.user._id })
      .populate('listing', 'title images price seller status transaction')
      .populate('participants', 'name _id')
      .sort({ updatedAt: -1 })
      .lean()

    res.json({ chats })
  } catch (err) {
    next(err)
  }
}

// GET /api/chats/:chatId/messages
exports.getMessages = async (req, res, next) => {
  try {
    const { chatId } = req.params

    const chat = await Chat.findOne({ _id: chatId, participants: req.user._id })
    if (!chat) throw new ApiError(404, 'Chat not found')

    const messages = await Message.find({ chat: chatId })
      .sort({ createdAt: 1 })
      .lean()

    const normalized = messages.map((m) => ({
      id:        String(m._id),
      senderId:  String(m.sender),
      text:      m.isDeleted ? 'This message was deleted' : m.text,
      timestamp: m.createdAt,
      isDeleted: m.isDeleted || false,
    }))

    res.json({ messages: normalized })
  } catch (err) {
    next(err)
  }
}

// DELETE /api/chats/:chatId/messages/:messageId — soft delete, sender only
exports.deleteMessage = async (req, res, next) => {
  try {
    const { chatId, messageId } = req.params
    // Participant check first: no probing message ids in other people's chats.
    const chat = await Chat.exists({ _id: chatId, participants: req.user._id })
    if (!chat) throw new ApiError(404, 'Message not found')
    const message = await Message.findOne({ _id: messageId, chat: chatId })
    if (!message) throw new ApiError(404, 'Message not found')

    if (String(message.sender) !== String(req.user._id)) {
      throw new ApiError(403, 'You can only delete your own messages')
    }

    if (message.isDeleted) return res.json({ success: true })

    message.isDeleted = true
    message.deletedAt = new Date()
    message.text      = 'This message was deleted'
    await message.save()
    // Keep the sidebar preview in sync when the latest message is deleted.
    await Chat.updateOne(
      { _id: message.chat, 'lastMessage.sender': message.sender, 'lastMessage.createdAt': message.createdAt },
      { $set: { 'lastMessage.text': 'This message was deleted' } }
    )

    res.json({ success: true })
  } catch (err) {
    next(err)
  }
}

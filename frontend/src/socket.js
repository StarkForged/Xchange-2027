import { io } from 'socket.io-client'
import useAuthStore from './Store/auth.Store'

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || 'http://localhost:5000'

// Singleton — one socket instance shared across the app
let socket = null

export const getSocket = () => {
  if (!socket) {
    socket = io(SOCKET_URL, {
      autoConnect: false,
      // The server authenticates every socket with the same JWT as the REST
      // API. A callback so each (re)connect sends the current token.
      auth: (cb) => cb({ token: useAuthStore.getState().token }),
      reconnectionAttempts: 5,
      reconnectionDelay: 1000,
    })
  }
  return socket
}

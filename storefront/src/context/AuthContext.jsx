import React, { createContext, useContext, useState } from 'react'
import { loginUser, registerUser } from '../api/client'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem('freshmart_token') || '')
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('freshmart_user')
      return saved ? JSON.parse(saved) : null
    } catch {
      return null
    }
  })

  const persist = (newToken, newUser) => {
    setToken(newToken)
    setUser(newUser)
    localStorage.setItem('freshmart_token', newToken)
    localStorage.setItem('freshmart_user', JSON.stringify(newUser))
  }

  const login = async (credentials) => {
    const data = await loginUser(credentials)
    persist(data.token, data.user)
    return data.user
  }

  const register = async (payload) => {
    const data = await registerUser(payload)
    persist(data.token, data.user)
    return data.user
  }

  const logout = () => {
    setToken('')
    setUser(null)
    localStorage.removeItem('freshmart_token')
    localStorage.removeItem('freshmart_user')
  }

  return (
    <AuthContext.Provider value={{ token, user, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}

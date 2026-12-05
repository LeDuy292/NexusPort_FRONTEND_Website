import React, { useState, useEffect, useCallback } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import useAuth from '../../hooks/useAuth'
import { openGoogleOAuthTab, getGoogleClientId } from '../../services/googleAuthService'
import TurnstileWidget from '../../components/Auth/TurnstileWidget'

export default function Login() {
  const navigate = useNavigate()
  const location = useLocation()
  const { loginWithToken } = useAuth()

  // Kiểm tra cờ kicked từ query params (chỉ khi có giá trị chính xác là 'duplicate')
  const kickedParam = new URLSearchParams(location.search).get('kicked')
  const [showDuplicateWarning, setShowDuplicateWarning] = useState(
    kickedParam === 'duplicate'
  )

  // Lắng nghe kết quả xác thực từ tab Google OAuth chuyển hướng về
  useEffect(() => {
    // 1. Kiểm tra hash URL khi Google OAuth redirect về (Implicit Flow)
    const hash = window.location.hash
    if (hash && (hash.includes('access_token=') || hash.includes('id_token='))) {
      const params = new URLSearchParams(hash.replace(/^#/, ''))
      const accessToken = params.get('access_token')
      const idToken = params.get('id_token')

      // Nếu đang chạy trong popup tab Google, gửi kết quả về tab chính rồi đóng lại
      if (window.opener && window.opener !== window) {
        try {
          window.opener.postMessage({ type: 'GOOGLE_AUTH_CALLBACK', accessToken, idToken }, window.location.origin)
          window.close()
          return
        } catch (_) { }
      }

      window.history.replaceState({}, '', window.location.pathname)
      if (accessToken || idToken) {
        handleGoogleLogin({ accessToken, idToken })
      }
    }

    // 2. Lắng nghe thông điệp từ popup tab Google gửi về
    const handleMessage = (event) => {
      if (event.origin !== window.location.origin) return
      if (event.data?.type === 'GOOGLE_AUTH_CALLBACK') {
        const { accessToken, idToken } = event.data
        if (accessToken || idToken) {
          handleGoogleLogin({ accessToken, idToken })
        }
      }
    }
    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [])

  // Dọn dẹp token cũ khi đang ở trang login và xử lý cờ duplicate warning
  useEffect(() => {
    try {
      localStorage.removeItem('user')
      localStorage.removeItem('token')
      sessionStorage.removeItem('user')
      sessionStorage.removeItem('token')
    } catch (_) { }

    if (kickedParam === 'duplicate') {
      setShowDuplicateWarning(true)
      window.history.replaceState({}, '', window.location.pathname)
    } else {
      setShowDuplicateWarning(false)
    }
  }, [kickedParam])

  // State form chính
  const [step, setStep] = useState(1)
  const [selectedRole, setSelectedRole] = useState(null)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [rememberMe, setRememberMe] = useState(() => {
    try {
      return localStorage.getItem('rememberMe') === 'true'
    } catch {
      return false
    }
  })
  const [loading, setLoading] = useState(false)
  const [toast, setToast] = useState(null)

  // State lỗi validation
  const [errors, setErrors] = useState({
    username: '',
    password: '',
    captcha: '',
    general: '',
  })

  // State CAPTCHA bảo mật đăng nhập (ưu tiên Cloudflare Turnstile, tự fallback sang SVG CAPTCHA ở local)
  const envTurnstileSiteKey = (import.meta.env.VITE_TURNSTILE_SITE_KEY || '').trim()
  const [captchaProvider, setCaptchaProvider] = useState(envTurnstileSiteKey ? 'turnstile' : 'svg')
  const [turnstileSiteKey, setTurnstileSiteKey] = useState(envTurnstileSiteKey)
  const [turnstileToken, setTurnstileToken] = useState('')
  const [turnstileResetKey, setTurnstileResetKey] = useState(0)
  const [captchaId, setCaptchaId] = useState('')
  const [captchaSvg, setCaptchaSvg] = useState('')
  const [captchaAnswer, setCaptchaAnswer] = useState('')
  const [captchaLoading, setCaptchaLoading] = useState(false)

  // State Đăng nhập bằng Google
  const [googleLoading, setGoogleLoading] = useState(false)
  const [googleError, setGoogleError] = useState('')

  // State Quên mật khẩu Modal
  const [showForgotModal, setShowForgotModal] = useState(false)
  const [forgotStep, setForgotStep] = useState(1) // 1: nhập email/username -> nhận OTP, 2: nhập OTP + mật khẩu mới
  const [forgotEmail, setForgotEmail] = useState('')
  const [forgotOtp, setForgotOtp] = useState('')
  const [maskedEmailSent, setMaskedEmailSent] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [forgotLoading, setForgotLoading] = useState(false)
  const [forgotErrors, setForgotErrors] = useState({
    email: '',
    otp: '',
    newPassword: '',
    confirmPassword: '',
  })

  // Điền sẵn thông tin đăng nhập nếu đã tích "Ghi nhớ đăng nhập" từ trước
  useEffect(() => {
    try {
      const isRemembered = localStorage.getItem('rememberMe') === 'true'
      const savedUsername = localStorage.getItem('rememberedUsername')
      const savedPassword = localStorage.getItem('rememberedPassword')
      if (isRemembered && savedUsername) {
        setUsername(savedUsername)
        if (savedPassword) setPassword(savedPassword)
        setRememberMe(true)
      }
    } catch (_) { }
  }, [])

  const roles = [
    {
      id: 'carrier',
      title: 'Công ty vận tải',
      desc: 'Quản lý đội xe container',
      roleName: 'Transport Company',
      icon: 'corporate_fare',
      iconBg: 'rgba(99,179,237,0.12)',
      iconColor: '#63b3ed',
      redirect: '/carrier-portal'
    },
    {
      id: 'gate',
      title: 'Kiểm soát cổng',
      desc: 'Kiểm soát cổng vào / ra',
      roleName: 'Gate Officer',
      icon: 'shield_with_heart',
      iconBg: 'rgba(72,187,120,0.12)',
      iconColor: '#48bb78',
      redirect: '/gate'
    },
    {
      id: 'operator',
      title: 'Điều phối viên',
      desc: 'Điều phối vận hành cảng',
      roleName: 'Dispatcher',
      icon: 'settings_suggest',
      iconBg: 'rgba(255,104,44,0.15)',
      iconColor: '#ff682c',
      redirect: '/dashboard'
    },
    {
      id: 'yard',
      title: 'Vận hành bãi',
      desc: 'Quản lý bãi container',
      roleName: 'Yard Operator',
      icon: 'forklift',
      iconBg: 'rgba(246,173,85,0.12)',
      iconColor: '#f6ad55',
      redirect: '/yard-staff/dashboard'
    },
    {
      id: 'shipping',
      title: 'Hãng tàu',
      desc: 'Lịch tàu, Manifest, eDO',
      roleName: 'Shipping Line',
      icon: 'directions_boat',
      iconBg: 'rgba(255,107,0,0.12)',
      iconColor: '#ff6b00',
      redirect: '/shipping-line/dashboard'
    },
    {
      id: 'admin',
      title: 'Quản trị viên',
      desc: 'Quản trị hệ thống',
      roleName: 'Administrator',
      icon: 'admin_panel_settings',
      iconBg: 'rgba(159,122,234,0.12)',
      iconColor: '#9f7aea',
      redirect: '/admin/carriers'
    }
  ]

  const showToastMessage = (msg, icon = 'check_circle', type = 'success') => {
    setToast({ msg, icon, type })
    setTimeout(() => setToast(null), 3500)
  }

  const handleSelectRole = (roleObj) => {
    setSelectedRole(roleObj)
    const isRemembered = localStorage.getItem('rememberMe') === 'true'
    if (isRemembered) {
      setUsername(localStorage.getItem('rememberedUsername') || '')
      setPassword(localStorage.getItem('rememberedPassword') || '')
    } else {
      setUsername('')
      setPassword('')
    }
    setErrors({ username: '', password: '', captcha: '', general: '' })
    setCaptchaAnswer('')
    setShowDuplicateWarning(false)
    window.history.replaceState({}, '', '/login')
    setTimeout(() => {
      setStep(2)
    }, 150)
  }

  const toggleRememberMe = () => {
    setRememberMe((prev) => {
      const nextVal = !prev
      if (!nextVal) {
        try {
          localStorage.removeItem('rememberMe')
          localStorage.removeItem('rememberedUsername')
          localStorage.removeItem('rememberedPassword')
          localStorage.removeItem('rememberedRole')
        } catch (_) { }
      }
      return nextVal
    })
  }

  // Validate form đăng nhập phía client
  const validateLoginForm = () => {
    const newErrors = { username: '', password: '', captcha: '', general: '' }
    let isValid = true

    const trimmedUser = username.trim()
    if (!trimmedUser) {
      newErrors.username = 'Vui lòng nhập tên đăng nhập hoặc email.'
      isValid = false
    } else if (trimmedUser.length < 3) {
      newErrors.username = 'Tên đăng nhập hoặc email phải có ít nhất 3 ký tự.'
      isValid = false
    }

    if (!password) {
      newErrors.password = 'Vui lòng nhập mật khẩu.'
      isValid = false
    } else if (password.length < 6) {
      newErrors.password = 'Mật khẩu phải có ít nhất 6 ký tự.'
      isValid = false
    }

    if (captchaProvider === 'turnstile') {
      if (!turnstileToken) {
        newErrors.captcha = 'Vui lòng hoàn tất xác minh bảo mật Cloudflare.'
        isValid = false
      }
    } else if (!captchaAnswer.trim()) {
      newErrors.captcha = 'Vui lòng nhập mã xác thực CAPTCHA.'
      isValid = false
    } else if (captchaAnswer.trim().length < 5) {
      newErrors.captcha = 'Mã CAPTCHA gồm 5 ký tự.'
      isValid = false
    }

    setErrors(newErrors)
    return isValid
  }

  const getAuthBaseUrl = () => {
    const raw = (import.meta.env.VITE_API_URL || '/api').trim().replace(/\/+$/, '')
    if (raw.startsWith('http') && !raw.endsWith('/api')) {
      return `${raw}/api`
    }
    return raw
  }

  const loadCaptcha = useCallback(async () => {
    setCaptchaLoading(true)
    setCaptchaAnswer('')
    setTurnstileToken('')
    try {
      const apiBase = getAuthBaseUrl()
      const res = await fetch(`${apiBase}/auth/captcha`, { cache: 'no-store' })
      const data = await res.json()
      if (res.ok && data?.success && data?.data) {
        if (data.data.provider === 'turnstile' && (data.data.siteKey || envTurnstileSiteKey)) {
          setCaptchaProvider('turnstile')
          setTurnstileSiteKey(data.data.siteKey || envTurnstileSiteKey)
          setTurnstileResetKey((k) => k + 1)
          return
        }
        if (data.data.captchaId) {
          setCaptchaProvider('svg')
          setCaptchaId(data.data.captchaId)
          setCaptchaSvg(data.data.svg || '')
        }
      }
    } catch (err) {
      console.error('Load CAPTCHA error:', err)
    } finally {
      setCaptchaLoading(false)
    }
  }, [envTurnstileSiteKey])

  useEffect(() => {
    if (step === 2) {
      loadCaptcha()
    }
  }, [step, loadCaptcha])

  const handleSubmit = async (e) => {
    if (e) e.preventDefault()
    if (!validateLoginForm()) {
      showToastMessage('Vui lòng kiểm tra lại thông tin nhập!', 'warning', 'error')
      return
    }

    setLoading(true)
    setErrors({ username: '', password: '', captcha: '', general: '' })

    try {
      const apiBase = getAuthBaseUrl()
      const response = await fetch(`${apiBase}/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          username: username.trim(),
          password: password.trim(),
          rememberMe,
          expectedRole: selectedRole?.roleName || undefined,
          captchaRequired: true,
          ...(captchaProvider === 'turnstile'
            ? { turnstileToken }
            : { captchaId, captchaAnswer: captchaAnswer.trim() }),
        })
      })

      const result = await response.json()

      if (!response.ok || !result.success) {
        setLoading(false)
        const fieldErrs = {
          username: '',
          password: '',
          captcha: '',
          general: result.message || 'Đăng nhập không thành công.',
        }
        if (result.errors && Array.isArray(result.errors)) {
          result.errors.forEach((err) => {
            if (err.field === 'username') fieldErrs.username = err.message
            if (err.field === 'password') fieldErrs.password = err.message
            if (err.field === 'captcha') {
              fieldErrs.captcha = err.message
              fieldErrs.general = ''
            }
          })
        }
        setErrors(fieldErrs)
        loadCaptcha()
        showToastMessage(result.message || 'Đăng nhập thất bại!', 'error', 'error')
        return
      }

      const { token, user } = result.data
      showToastMessage(`Chào mừng ${user.fullName || user.username}! Đang chuyển hướng...`, 'check_circle', 'success')

      const authUser = { ...user, token }
      localStorage.setItem('user', JSON.stringify(authUser))
      sessionStorage.setItem('user', JSON.stringify(authUser))
      if (token) {
        localStorage.setItem('token', token)
        sessionStorage.setItem('token', token)
      }
      if (rememberMe) {
        localStorage.setItem('rememberMe', 'true')
        localStorage.setItem('rememberedUsername', username.trim())
        localStorage.setItem('rememberedPassword', password)
        if (selectedRole?.id) {
          localStorage.setItem('rememberedRole', selectedRole.id)
        }
      } else {
        localStorage.removeItem('rememberMe')
        localStorage.removeItem('rememberedUsername')
        localStorage.removeItem('rememberedPassword')
        localStorage.removeItem('rememberedRole')
      }
      if (loginWithToken) {
        loginWithToken(user, token, rememberMe)
      }

      // Xác định đường dẫn điều hướng chính xác theo vai trò từ Backend
      const normalizedRole = (user.role || '').trim().toLowerCase()
      let redirectPath = '/dashboard'
      if (normalizedRole === 'yard operator' || normalizedRole === 'yard staff' || normalizedRole === 'yard') {
        redirectPath = '/yard-staff/dashboard'
      } else if (normalizedRole === 'dispatcher' || normalizedRole === 'operator') {
        redirectPath = '/dashboard'
      } else if (normalizedRole === 'gate officer' || normalizedRole === 'gate') {
        redirectPath = '/gate'

      } else if (normalizedRole === 'shipping line' || normalizedRole === 'shipping') {
        redirectPath = '/shipping-line/dashboard'
      } else if (normalizedRole === 'transport company' || normalizedRole === 'carrier' || normalizedRole === 'carrier staff' || normalizedRole === 'công ty vận tải') {
        redirectPath = '/carrier-portal'
      } else if (normalizedRole === 'driver') {
        redirectPath = '/driver-portal'
      } else if (normalizedRole === 'administrator' || normalizedRole === 'admin') {
        redirectPath = '/dashboard'
      }

      setTimeout(() => {
        setLoading(false)
        navigate(redirectPath, { replace: true })
      }, 350)

    } catch (err) {
      console.error('Login error:', err)
      setErrors((prev) => ({ ...prev, general: 'Không thể kết nối đến máy chủ backend!' }))
      showToastMessage('Không thể kết nối đến máy chủ backend!', 'error', 'error')
      setLoading(false)
    }
  }

  // Hàm điều hướng theo vai trò được cấp phép từ Backend
  const handleRedirectByRole = (user) => {
    const normalizedRole = (user.role || '').trim().toLowerCase()
    let redirectPath = '/dashboard'
    if (normalizedRole === 'yard operator' || normalizedRole === 'yard staff' || normalizedRole === 'yard') {
      redirectPath = '/yard-staff/dashboard'
    } else if (normalizedRole === 'dispatcher' || normalizedRole === 'operator') {
      redirectPath = '/dashboard'
    } else if (normalizedRole === 'gate officer' || normalizedRole === 'gate') {
      redirectPath = '/gate'
    } else if (normalizedRole === 'hãng tàu' || normalizedRole === 'shipping line') {
      redirectPath = '/shipping-line/overview'
    } else if (normalizedRole === 'transport company' || normalizedRole === 'carrier' || normalizedRole === 'carrier staff' || normalizedRole === 'công ty vận tải') {
      redirectPath = '/carrier-portal'
    } else if (normalizedRole === 'driver') {
      redirectPath = '/driver-portal'
    } else if (normalizedRole === 'administrator' || normalizedRole === 'admin') {
      redirectPath = '/dashboard'
    }
    return redirectPath
  }

  // Xử lý đăng nhập bằng tài khoản Google (kiểm tra Whitelist từ Backend)
  const handleGoogleLogin = async ({ credential, idToken, accessToken, email }) => {
    setGoogleLoading(true)
    setGoogleError('')
    setErrors({ username: '', password: '', general: '' })

    try {
      const apiBase = getAuthBaseUrl()
      const response = await fetch(`${apiBase}/auth/google`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          credential,
          idToken,
          accessToken,
          email,
          expectedRole: selectedRole?.roleName || undefined,
          rememberMe,
        }),
      })

      const result = await response.json()

      if (!response.ok || !result.success) {
        setGoogleLoading(false)
        const errorMsg = result.message || 'Đăng nhập Google thất bại.'
        setGoogleError(errorMsg)
        showToastMessage(errorMsg, 'error', 'error')
        return
      }

      const { token, user } = result.data
      showToastMessage(`Chào mừng ${user.fullName || user.username}! Đang chuyển hướng...`, 'check_circle', 'success')

      const authUser = { ...user, token }
      localStorage.setItem('user', JSON.stringify(authUser))
      sessionStorage.setItem('user', JSON.stringify(authUser))
      if (token) {
        localStorage.setItem('token', token)
        sessionStorage.setItem('token', token)
      }
      if (loginWithToken) {
        loginWithToken(user, token, rememberMe)
      }

      const redirectPath = handleRedirectByRole(user)

      setTimeout(() => {
        setGoogleLoading(false)
        navigate(redirectPath, { replace: true })
      }, 350)
    } catch (err) {
      console.error('Google login error:', err)
      setGoogleLoading(false)
      const msg = 'Không thể kết nối đến máy chủ backend!'
      setGoogleError(msg)
      showToastMessage(msg, 'wifi_off', 'error')
    }
  }

  // Mở tab Google OAuth chính thức để người dùng chọn tài khoản Gmail
  const handleInitiateGoogleSignIn = () => {
    setGoogleError('')
    setGoogleLoading(true)
    showToastMessage('Đang mở tab Google để chọn tài khoản Gmail...', 'account_circle', 'info')

    try {
      openGoogleOAuthTab({
        onSuccess: async ({ accessToken, idToken }) => {
          await handleGoogleLogin({ accessToken, idToken })
        },
        onError: (err) => {
          setGoogleLoading(false)
          const msg = err.message || 'Không thể mở tab đăng nhập Google.'
          setGoogleError(msg)
          showToastMessage(msg, 'error', 'error')
        },
      })
    } catch (err) {
      setGoogleLoading(false)
      const msg = err.message || 'Không thể mở tab Google.'
      setGoogleError(msg)
      showToastMessage(msg, 'error', 'error')
    }
  }

  // Xử lý gửi yêu cầu OTP quên mật khẩu
  const handleRequestOtp = async (e) => {
    if (e) e.preventDefault()
    if (!forgotEmail.trim()) {
      setForgotErrors((prev) => ({ ...prev, email: 'Vui lòng nhập Email hoặc Tên đăng nhập.' }))
      return
    }

    setForgotErrors({ email: '', otp: '', newPassword: '', confirmPassword: '' })
    setForgotLoading(true)
    try {
      const apiBase = getAuthBaseUrl()
      const res = await fetch(`${apiBase}/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: forgotEmail.trim() })
      })

      const data = await res.json()
      if (!res.ok || !data.success) {
        setForgotErrors((prev) => ({ ...prev, email: data.message || 'Yêu cầu thất bại!' }))
        showToastMessage(data.message || 'Yêu cầu thất bại!', 'error', 'error')
        setForgotLoading(false)
        return
      }

      const maskedEmail = data.data?.maskedEmail || data.data?.email || forgotEmail.trim()
      setMaskedEmailSent(maskedEmail)
      showToastMessage(data.message || 'Mã OTP đã được gửi về email của bạn!', 'check_circle', 'success')
      setForgotStep(2)
      setForgotLoading(false)
    } catch (err) {
      console.error(err)
      showToastMessage('Không thể kết nối máy chủ!', 'error', 'error')
      setForgotLoading(false)
    }
  }

  // Xử lý xác nhận OTP và đặt lại mật khẩu mới
  const handleResetPassword = async (e) => {
    if (e) e.preventDefault()
    const errs = { email: '', otp: '', newPassword: '', confirmPassword: '' }
    let valid = true

    if (!forgotOtp.trim()) {
      errs.otp = 'Vui lòng nhập mã xác thực OTP.'
      valid = false
    } else if (forgotOtp.trim().length !== 6) {
      errs.otp = 'Mã OTP bao gồm chính xác 6 chữ số.'
      valid = false
    }

    if (!newPassword.trim()) {
      errs.newPassword = 'Vui lòng nhập mật khẩu mới.'
      valid = false
    } else if (newPassword.trim().length < 6) {
      errs.newPassword = 'Mật khẩu mới phải có ít nhất 6 ký tự.'
      valid = false
    }

    if (!confirmPassword.trim()) {
      errs.confirmPassword = 'Vui lòng xác nhận mật khẩu mới.'
      valid = false
    } else if (newPassword !== confirmPassword) {
      errs.confirmPassword = 'Mật khẩu xác nhận không khớp!'
      valid = false
    }

    setForgotErrors(errs)
    if (!valid) return

    setForgotLoading(true)
    try {
      const apiBase = getAuthBaseUrl()
      const res = await fetch(`${apiBase}/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: forgotEmail.trim(),
          otp: forgotOtp.trim(),
          newPassword: newPassword.trim()
        })
      })

      const data = await res.json()
      if (!res.ok || !data.success) {
        showToastMessage(data.message || 'Đặt lại mật khẩu thất bại!', 'error', 'error')
        setForgotLoading(false)
        return
      }

      showToastMessage('Đặt lại mật khẩu thành công! Bạn có thể đăng nhập.', 'check_circle', 'success')
      setUsername(forgotEmail)
      setPassword(newPassword)
      setShowForgotModal(false)
      setForgotLoading(false)
    } catch (err) {
      console.error(err)
      showToastMessage('Không thể kết nối máy chủ!', 'error', 'error')
      setForgotLoading(false)
    }
  }

  return (
    <div className="min-h-screen overflow-x-hidden relative bg-[#080808] text-white font-sans selection:bg-[#ff682c] selection:text-white">
      {/* Background layers */}
      <div
        className="absolute inset-0 pointer-events-none opacity-4"
        style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)' opacity='0.04'/%3E%3C/svg%3E")`
        }}
      />

      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage: `linear-gradient(rgba(255,104,44,0.04) 1px, transparent 1px), linear-gradient(90deg, rgba(255,104,44,0.04) 1px, transparent 1px)`,
          backgroundSize: '60px 60px'
        }}
      />

      {/* Glow Orbs */}
      <div className="absolute top-[-10%] left-[-10%] w-[500px] h-[500px] bg-[#ff682c] rounded-full blur-[100px] opacity-15 pointer-events-none animate-pulse" />
      <div className="absolute top-[50%] right-[-8%] w-[400px] h-[400px] bg-[#ff9f6b] rounded-full blur-[100px] opacity-15 pointer-events-none" />
      <div className="absolute bottom-[-5%] left-[30%] w-[300px] h-[300px] bg-[#ffcca3] rounded-full blur-[100px] opacity-10 pointer-events-none" />

      {/* Port Silhouette SVG */}
      <div className="absolute bottom-0 left-0 right-0 opacity-[0.035] pointer-events-none select-none">
        <svg viewBox="0 0 1440 200" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="none" className="w-full">
          <path d="M0,200 L0,140 L40,140 L40,80 L50,80 L50,60 L60,60 L60,80 L70,80 L70,140 L120,140 L120,100 L140,100 L140,60 L160,60 L160,40 L170,40 L170,60 L190,60 L190,100 L210,100 L210,140 L280,140 L280,120 L300,120 L300,100 L320,100 L320,80 L330,80 L330,60 L340,60 L340,80 L350,80 L350,100 L370,100 L370,120 L390,120 L390,140 L500,140 L500,120 L510,120 L510,40 L515,40 L515,30 L520,30 L520,40 L525,40 L525,120 L560,120 L560,140 L650,140 L650,100 L680,100 L680,80 L700,80 L700,60 L710,60 L710,40 L720,40 L720,60 L730,60 L730,80 L750,80 L750,100 L780,100 L780,140 L900,140 L900,160 L1000,160 L1000,130 L1010,130 L1010,100 L1020,100 L1020,80 L1030,80 L1030,60 L1040,60 L1040,80 L1050,80 L1050,100 L1060,100 L1060,130 L1070,130 L1070,160 L1200,160 L1200,140 L1250,140 L1250,80 L1260,80 L1260,50 L1270,50 L1270,80 L1280,80 L1280,140 L1440,140 L1440,200 Z" fill="#ff682c" />
        </svg>
      </div>

      {/* Main Container */}
      <div className="relative z-10 min-h-screen flex">

        {/* LEFT BRANDING */}
        <div className="hidden lg:flex flex-col justify-between w-[480px] flex-shrink-0 p-12">
          <div>
            <div className="flex items-center gap-3">
              <img
                src="/nexusport-logo.png"
                alt="NexusPort Logo"
                className="w-11 h-11 object-contain rounded-xl shadow-lg border border-white/10 bg-white/5 p-1"
              />
              <h1 className="text-[26px] font-bold tracking-tight text-white font-sans">
                NexusPort<span className="text-[#ff682c]">.</span>
              </h1>
            </div>
            <p className="mt-4 text-[13px] text-white/40 font-medium uppercase tracking-[0.12em]">
              Terminal Management System
            </p>
          </div>

          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-[#ff682c]/25 bg-[#ff682c]/10 mb-8">
              <span className="w-1.5 h-1.5 rounded-full bg-[#ff682c] animate-ping inline-block flex-shrink-0" />
              <span className="text-[11px] text-[#ff682c] font-semibold tracking-wide uppercase">Hệ thống đang hoạt động</span>
            </div>

            <h2 className="text-[52px] leading-[1.05] tracking-[-1.5px] font-bold text-white">
              Quản lý<br />
              cảng biển<br />
              <span className="text-[#ff682c]">thông minh.</span>
            </h2>

            <p className="mt-6 text-[15px] text-white/45 leading-relaxed max-w-[320px]">
              Nền tảng điều phối vận hành cảng container tích hợp AI — từ cổng kiểm soát đến quản lý bãi và thanh toán tự động.
            </p>
          </div>

          <div>
            <div className="grid grid-cols-3 gap-4">
              <div className="bg-white/5 border border-white/10 backdrop-blur-md rounded-xl p-4">
                <div className="text-[24px] font-bold text-white tracking-[-0.5px]">12k+</div>
                <div className="text-[11px] text-white/35 mt-0.5 font-medium">Container/ngày</div>
              </div>
              <div className="bg-white/5 border border-white/10 backdrop-blur-md rounded-xl p-4">
                <div className="text-[24px] font-bold text-white tracking-[-0.5px]">99.8%</div>
                <div className="text-[11px] text-white/35 mt-0.5 font-medium">Độ chính xác AI</div>
              </div>
              <div className="bg-white/5 border border-white/10 backdrop-blur-md rounded-xl p-4">
                <div className="text-[24px] font-bold text-white tracking-[-0.5px]">24/7</div>
                <div className="text-[11px] text-white/35 mt-0.5 font-medium">Vận hành liên tục</div>
              </div>
            </div>
            <div className="mt-8 text-[12px] text-white/25">
              © 2026 NexusPort. Cảng Tiên Sa, Đà Nẵng, Việt Nam.
            </div>
          </div>
        </div>

        {/* RIGHT CARD CONTAINER */}
        <div className="flex-1 flex items-center justify-center p-4 sm:p-8">
          <div className="w-full max-w-[490px]">

            {/* Mobile Header */}
            <div className="flex items-center gap-2 mb-8 lg:hidden">
              <div className="w-8 h-8 bg-[#ff682c] rounded-lg flex items-center justify-center">
                <span className="material-symbols-outlined text-white text-[18px]">anchor</span>
              </div>
              <span className="text-[22px] font-bold tracking-tight text-white">NexusPort<span className="text-[#ff682c]">.</span></span>
            </div>

            {/* Glass Card */}
            <div className="bg-white/[0.03] border border-white/10 backdrop-blur-2xl rounded-2xl p-6 sm:p-7 shadow-2xl transition-all">

              {/* Banner cảnh báo phiên cũ đã bị đăng xuất vì có phiên mới đăng nhập */}
              {showDuplicateWarning && (
                <div className="mb-5 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs flex items-start gap-3 animate-fadeIn">
                  <span className="material-symbols-outlined text-amber-400 text-lg flex-shrink-0 mt-0.5">warning</span>
                  <div className="flex-1">
                    <div className="font-bold text-amber-200 text-[12.5px]">Phiên đăng nhập đã kết thúc</div>
                    <div className="text-amber-300/80 mt-0.5 leading-relaxed text-[11.5px]">
                      Tài khoản của bạn vừa được đăng nhập trên một thiết bị hoặc trình duyệt khác. Phiên làm việc trước đó đã tự động đăng xuất.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowDuplicateWarning(false)
                      window.history.replaceState({}, '', '/login')
                    }}
                    className="text-amber-400/60 hover:text-amber-200 p-1"
                    title="Đóng thông báo"
                  >
                    <span className="material-symbols-outlined text-sm">close</span>
                  </button>
                </div>
              )}

              {/* Step indicator */}
              <div className="flex items-center gap-2 mb-5">
                <div className="flex items-center gap-2 cursor-pointer" onClick={() => step === 2 && setStep(1)}>
                  <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold ${step === 1 ? 'bg-[#ff682c] text-white' : 'bg-white/10 text-white/40'}`}>
                    {step === 1 ? '1' : <span className="material-symbols-outlined text-[14px]">check</span>}
                  </div>
                  <span className={`text-[12px] font-semibold ${step === 1 ? 'text-[#ff682c]' : 'text-white/40'}`}>
                    Chọn vai trò
                  </span>
                </div>
                <div className="flex-1 h-px bg-white/10 mx-2" />
                <div className={`flex items-center gap-2 ${step === 2 ? '' : 'opacity-35'}`}>
                  <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold ${step === 2 ? 'bg-[#ff682c] text-white' : 'border border-white/25 text-white/60'}`}>
                    2
                  </div>
                  <span className={`text-[12px] font-semibold ${step === 2 ? 'text-[#ff682c]' : 'text-white/50'}`}>
                    Xác thực
                  </span>
                </div>
              </div>

              {/* STEP 1: CHỌN VAI TRÒ */}
              {step === 1 && (
                <div className="animate-fadeIn">
                  <div className="mb-4">
                    <h2 className="text-white font-bold text-[20px] tracking-[-0.3px]">Xin chào!</h2>
                    <p className="text-white/40 text-[12px] mt-1 font-medium">Chọn vai trò của bạn để tiếp tục đăng nhập</p>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    {roles.map((r) => {
                      const isSelected = selectedRole?.id === r.id
                      return (
                        <div
                          key={r.id}
                          onClick={() => handleSelectRole(r)}
                          className={`relative bg-white/[0.04] border rounded-xl p-3 cursor-pointer transition-all duration-200 overflow-hidden hover:-translate-y-0.5 hover:shadow-lg ${isSelected
                              ? 'border-[#ff682c] bg-[#ff682c]/10 shadow-[0_0_0_1px_rgba(255,104,44,0.3)]'
                              : 'border-white/10 hover:border-[#ff682c]/40 hover:bg-white/[0.07]'
                            }`}
                        >
                          <div className="flex items-center gap-2.5 relative z-10">
                            <div
                              className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0"
                              style={{ backgroundColor: r.iconBg }}
                            >
                              <span className="material-symbols-outlined text-[19px]" style={{ color: r.iconColor }}>
                                {r.icon}
                              </span>
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="text-white text-[12.5px] font-semibold leading-tight truncate">{r.title}</div>
                              <div className="text-white/40 text-[10px] mt-0.5 truncate">{r.desc}</div>
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>

                  <div className="relative my-3.5 flex items-center justify-center">
                    <div className="border-t border-white/10 w-full" />
                    <span className="bg-[#121212] px-3 text-[11px] font-semibold text-white/30 uppercase tracking-wider">
                      hoặc
                    </span>
                    <div className="border-t border-white/10 w-full" />
                  </div>

                  <button
                    type="button"
                    onClick={handleInitiateGoogleSignIn}
                    disabled={googleLoading}
                    className="w-full bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 hover:border-white/20 text-white font-medium text-[13px] py-3 px-4 rounded-xl transition-all flex items-center justify-center gap-3 shadow-sm hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-50"
                  >
                    <svg className="w-4 h-4 flex-shrink-0" viewBox="0 0 24 24">
                      <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z" />
                      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.33 24 12 24z" />
                      <path fill="#FBBC05" d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.99 0 12s.45 3.82 1.25 5.42l4.03-3.15z" />
                      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z" />
                    </svg>
                    <span>Đăng nhập nhanh với Google</span>
                  </button>
                </div>
              )}

              {/* STEP 2: NHẬP THÔNG TIN TÀI KHOẢN VÀ MẬT KHẨU */}
              {step === 2 && (
                <div className="animate-fadeIn">
                  <div className="flex items-center gap-3 mb-6">
                    <button
                      type="button"
                      onClick={() => {
                        setStep(1)
                        setErrors({ username: '', password: '', captcha: '', general: '' })
                        setCaptchaAnswer('')
                      }}
                      className="w-8 h-8 rounded-full border border-white/12 flex items-center justify-center text-white/50 hover:text-white hover:border-white/25 transition-all"
                      title="Chọn lại vai trò"
                    >
                      <span className="material-symbols-outlined text-[16px]">arrow_back</span>
                    </button>
                    <div className="flex items-center gap-2 px-3 py-1.5 rounded-full border border-[#ff682c]/30 bg-[#ff682c]/10">
                      <span className="material-symbols-outlined text-[#ff682c] text-[14px]">
                        {selectedRole?.icon || 'person'}
                      </span>
                      <span className="text-[#ff682c] text-[12px] font-semibold">
                        {selectedRole?.title}
                      </span>
                    </div>
                  </div>

                  <div className="mb-6">
                    <h2 className="text-white font-bold text-[22px] tracking-[-0.3px]">Đăng nhập</h2>
                    <p className="text-white/40 text-[13px] mt-1.5 font-medium">Nhập thông tin xác thực của bạn</p>
                  </div>

                  {/* Lỗi tổng quát (Role mismatch / Account disabled / Connection) */}
                  {errors.general && (
                    <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs flex items-start gap-2.5 mb-5 font-medium leading-relaxed animate-fadeIn">
                      <span className="material-symbols-outlined text-red-400 text-base flex-shrink-0 mt-0.5">error</span>
                      <span>{errors.general}</span>
                    </div>
                  )}

                  <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                    {/* TRƯỜNG USERNAME / EMAIL */}
                    <div>
                      <label className="block text-[12px] font-semibold text-white/45 uppercase tracking-[0.08em] mb-2">
                        Tên đăng nhập / Email <span className="text-[#ff682c]">*</span>
                      </label>
                      <div className="relative">
                        <span className={`material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-[18px] transition-colors ${errors.username ? 'text-red-400' : 'text-white/25'}`}>
                          person
                        </span>
                        <input
                          type="text"
                          value={username}
                          onChange={(e) => {
                            setUsername(e.target.value)
                            if (errors.username) setErrors((prev) => ({ ...prev, username: '' }))
                            if (errors.general) setErrors((prev) => ({ ...prev, general: '' }))
                          }}
                          placeholder="Nhập tên đăng nhập hoặc email..."
                          className={`w-full rounded-lg py-3 pl-11 pr-4 text-white text-[14px] font-medium outline-none transition-all placeholder:text-white/30 ${errors.username
                              ? 'bg-red-500/[0.06] border border-red-500/70 focus:border-red-400 focus:ring-2 focus:ring-red-500/20'
                              : 'bg-white/5 border border-white/12 focus:border-[#ff682c]/60 focus:bg-white/[0.07] focus:ring-2 focus:ring-[#ff682c]/10'
                            }`}
                        />
                      </div>
                      {errors.username && (
                        <p className="mt-1.5 text-[12px] text-red-400 flex items-center gap-1 font-medium animate-fadeIn">
                          <span className="material-symbols-outlined text-[14px]">error</span>
                          {errors.username}
                        </p>
                      )}
                    </div>

                    {/* TRƯỜNG PASSWORD */}
                    <div>
                      <label className="block text-[12px] font-semibold text-white/45 uppercase tracking-[0.08em] mb-2">
                        Mật khẩu <span className="text-[#ff682c]">*</span>
                      </label>
                      <div className="relative">
                        <span className={`material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-[18px] transition-colors ${errors.password ? 'text-red-400' : 'text-white/25'}`}>
                          lock
                        </span>
                        <input
                          type={showPassword ? 'text' : 'password'}
                          value={password}
                          onChange={(e) => {
                            setPassword(e.target.value)
                            if (errors.password) setErrors((prev) => ({ ...prev, password: '' }))
                            if (errors.general) setErrors((prev) => ({ ...prev, general: '' }))
                          }}
                          placeholder="••••••••••••"
                          className={`w-full rounded-lg py-3 pl-11 pr-11 text-white text-[14px] font-medium outline-none transition-all placeholder:text-white/30 ${errors.password
                              ? 'bg-red-500/[0.06] border border-red-500/70 focus:border-red-400 focus:ring-2 focus:ring-red-500/20'
                              : 'bg-white/5 border border-white/12 focus:border-[#ff682c]/60 focus:bg-white/[0.07] focus:ring-2 focus:ring-[#ff682c]/10'
                            }`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-4 top-1/2 -translate-y-1/2 text-white/25 hover:text-white/60 transition-colors"
                          tabIndex={-1}
                        >
                          <span className="material-symbols-outlined text-[18px]">
                            {showPassword ? 'visibility_off' : 'visibility'}
                          </span>
                        </button>
                      </div>
                      {errors.password && (
                        <p className="mt-1.5 text-[12px] text-red-400 flex items-center gap-1 font-medium animate-fadeIn">
                          <span className="material-symbols-outlined text-[14px]">error</span>
                          {errors.password}
                        </p>
                      )}
                    </div>

                    {/* TRƯỜNG MÃ XÁC THỰC CAPTCHA / CLOUDFLARE TURNSTILE */}
                    <div>
                      <label className="block text-[12px] font-semibold text-white/45 uppercase tracking-[0.08em] mb-2">
                        {captchaProvider === 'turnstile' ? 'Xác minh bảo mật' : 'Mã xác thực (CAPTCHA)'}{' '}
                        <span className="text-[#ff682c]">*</span>
                      </label>
                      {captchaProvider === 'turnstile' && turnstileSiteKey ? (
                        <TurnstileWidget
                          siteKey={turnstileSiteKey}
                          resetKey={turnstileResetKey}
                          onVerify={(token) => {
                            setTurnstileToken(token)
                            if (errors.captcha) setErrors((prev) => ({ ...prev, captcha: '' }))
                            if (errors.general) setErrors((prev) => ({ ...prev, general: '' }))
                          }}
                          onExpire={() => {
                            setTurnstileToken('')
                            setErrors((prev) => ({ ...prev, captcha: 'Phiên xác minh đã hết hạn, vui lòng xác minh lại.' }))
                          }}
                          onError={() => {
                            setTurnstileToken('')
                          }}
                        />
                      ) : (
                        <div className="flex items-stretch gap-2.5">
                          <div className="relative flex-1">
                            <span className={`material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-[18px] transition-colors ${errors.captcha ? 'text-red-400' : 'text-white/25'}`}>
                              verified_user
                            </span>
                            <input
                              type="text"
                              value={captchaAnswer}
                              maxLength={5}
                              autoComplete="off"
                              spellCheck={false}
                              onChange={(e) => {
                                setCaptchaAnswer(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                                if (errors.captcha) setErrors((prev) => ({ ...prev, captcha: '' }))
                                if (errors.general) setErrors((prev) => ({ ...prev, general: '' }))
                              }}
                              placeholder="Nhập 5 ký tự..."
                              className={`w-full h-12 rounded-lg py-2.5 pl-10 pr-3 text-white text-[14px] font-mono font-bold tracking-[0.22em] uppercase outline-none transition-all placeholder:text-white/30 placeholder:font-sans placeholder:font-medium placeholder:tracking-normal placeholder:normal-case ${errors.captcha
                                  ? 'bg-red-500/[0.06] border border-red-500/70 focus:border-red-400 focus:ring-2 focus:ring-red-500/20'
                                  : 'bg-white/5 border border-white/12 focus:border-[#ff682c]/60 focus:bg-white/[0.07] focus:ring-2 focus:ring-[#ff682c]/10'
                                }`}
                            />
                          </div>

                          <div
                            onClick={loadCaptcha}
                            title="Nhấn để đổi mã CAPTCHA khác"
                            className="h-12 w-[144px] flex-shrink-0 rounded-lg border border-white/15 bg-[#0b0d13] overflow-hidden flex items-center justify-center cursor-pointer select-none hover:border-[#ff682c]/60 transition-colors"
                          >
                            {captchaLoading ? (
                              <span className="text-[11px] text-white/40 font-medium">Đang tải...</span>
                            ) : captchaSvg ? (
                              <img
                                src={`data:image/svg+xml;utf8,${encodeURIComponent(captchaSvg)}`}
                                alt="Mã CAPTCHA"
                                className="w-full h-full object-contain pointer-events-none"
                                draggable={false}
                              />
                            ) : (
                              <span className="text-[11px] text-amber-400/80 font-medium">Bấm tải lại</span>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={loadCaptcha}
                            disabled={captchaLoading}
                            title="Làm mới mã CAPTCHA"
                            className="h-12 w-11 flex-shrink-0 rounded-lg bg-white/5 hover:bg-white/10 border border-white/12 hover:border-[#ff682c]/50 text-white/60 hover:text-[#ff682c] flex items-center justify-center transition-all disabled:opacity-50"
                          >
                            <span className={`material-symbols-outlined text-[19px] ${captchaLoading ? 'animate-spin' : ''}`}>
                              refresh
                            </span>
                          </button>
                        </div>
                      )}
                      {errors.captcha && (
                        <p className="mt-1.5 text-[12px] text-red-400 flex items-center gap-1 font-medium animate-fadeIn">
                          <span className="material-symbols-outlined text-[14px]">error</span>
                          {errors.captcha}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <button
                        type="button"
                        onClick={toggleRememberMe}
                        className="flex items-center gap-2.5 cursor-pointer group select-none bg-transparent border-0 p-0 text-left focus:outline-none"
                      >
                        <div
                          className={`w-4 h-4 rounded border transition-colors flex items-center justify-center ${rememberMe ? 'bg-[#ff682c] border-[#ff682c]' : 'border-white/20 group-hover:border-[#ff682c]/50'
                            }`}
                        >
                          {rememberMe && <span className="material-symbols-outlined text-white text-[12px] font-bold">check</span>}
                        </div>
                        <span className={`text-[13px] font-medium transition-colors ${rememberMe ? 'text-white' : 'text-white/40 group-hover:text-white/70'}`}>
                          Ghi nhớ đăng nhập
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setForgotEmail(username)
                          setForgotStep(1)
                          setForgotErrors({ email: '', otp: '', newPassword: '', confirmPassword: '' })
                          setShowForgotModal(true)
                        }}
                        className="text-[#ff682c] text-[13px] font-semibold hover:underline"
                      >
                        Quên mật khẩu?
                      </button>
                    </div>

                    <div className="pt-2">
                      <button
                        type="submit"
                        disabled={loading}
                        className="w-full bg-[#ff682c] hover:bg-[#e05520] text-white font-semibold text-[14px] py-3.5 px-6 rounded-lg transition-all shadow-lg hover:shadow-[#ff682c]/30 hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-50 disabled:pointer-events-none flex items-center justify-center"
                      >
                        {loading ? (
                          <span className="flex items-center gap-2">
                            <svg className="animate-spin w-4 h-4 text-white" viewBox="0 0 24 24" fill="none">
                              <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" strokeDasharray="40" strokeDashoffset="10" opacity="0.4" />
                              <path d="M12 2a10 10 0 0110 10" stroke="currentColor" strokeWidth="3" />
                            </svg>
                            Đang xác thực...
                          </span>
                        ) : (
                          'Đăng nhập vào hệ thống'
                        )}
                      </button>
                    </div>

                    <div className="relative my-4 flex items-center justify-center">
                      <div className="border-t border-white/10 w-full" />
                      <span className="bg-[#121212] px-3 text-[11px] font-semibold text-white/30 uppercase tracking-wider">
                        hoặc
                      </span>
                      <div className="border-t border-white/10 w-full" />
                    </div>

                    <button
                      type="button"
                      onClick={handleInitiateGoogleSignIn}
                      disabled={googleLoading}
                      className="w-full bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 hover:border-white/20 text-white font-medium text-[13px] py-3 px-4 rounded-xl transition-all flex items-center justify-center gap-3 shadow-sm hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-50"
                    >
                      <svg className="w-4 h-4 flex-shrink-0" viewBox="0 0 24 24">
                        <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z" />
                        <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.33 24 12 24z" />
                        <path fill="#FBBC05" d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.99 0 12s.45 3.82 1.25 5.42l4.03-3.15z" />
                        <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z" />
                      </svg>
                      <span>Đăng nhập bằng Google</span>
                    </button>
                  </form>
                </div>
              )}

            </div>

          </div>
        </div>

      </div>

      {/* MODAL QUÊN MẬT KHẨU */}
      {showForgotModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-fadeIn">
          <div className="w-full max-w-[440px] bg-[#121212] border border-white/15 rounded-2xl p-6 shadow-2xl relative">
            <button
              onClick={() => setShowForgotModal(false)}
              className="absolute right-4 top-4 w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-white/50 hover:text-white transition-colors"
            >
              <span className="material-symbols-outlined text-[18px]">close</span>
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-[#ff682c]/15 border border-[#ff682c]/30 flex items-center justify-center">
                <span className="material-symbols-outlined text-[#ff682c] text-[22px]">lock_reset</span>
              </div>
              <div>
                <h3 className="text-white font-bold text-[18px]">Khôi phục mật khẩu</h3>
                <p className="text-white/40 text-[12px]">
                  {forgotStep === 1 ? 'Bước 1: Nhập Email hoặc Tên đăng nhập' : 'Bước 2: Xác thực mã OTP & Đổi mật khẩu'}
                </p>
              </div>
            </div>

            {forgotStep === 1 ? (
              <form onSubmit={handleRequestOtp} className="space-y-4 mt-4" noValidate>
                <div>
                  <label className="block text-[11px] font-semibold text-white/45 uppercase tracking-wider mb-2">
                    Email / Tên đăng nhập <span className="text-[#ff682c]">*</span>
                  </label>
                  <div className="relative">
                    <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-white/30 text-[18px]">mail</span>
                    <input
                      type="text"
                      value={forgotEmail}
                      onChange={(e) => {
                        setForgotEmail(e.target.value)
                        if (forgotErrors.email) setForgotErrors((prev) => ({ ...prev, email: '' }))
                      }}
                      placeholder="admin hoặc admin@nexusport.vn"
                      className={`w-full rounded-lg py-2.5 pl-10 pr-4 text-white text-[13px] outline-none transition-all ${forgotErrors.email
                          ? 'bg-red-500/[0.06] border border-red-500/70 focus:border-red-400'
                          : 'bg-white/5 border border-white/12 focus:border-[#ff682c]'
                        }`}
                    />
                  </div>
                  {forgotErrors.email && (
                    <p className="mt-1 text-[11px] text-red-400 flex items-center gap-1 font-medium">
                      <span className="material-symbols-outlined text-[13px]">error</span>
                      {forgotErrors.email}
                    </p>
                  )}
                </div>

                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowForgotModal(false)}
                    className="flex-1 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg py-2.5 text-white/60 text-[13px] font-semibold transition-all"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={forgotLoading}
                    className="flex-1 bg-[#ff682c] hover:bg-[#e05520] text-white rounded-lg py-2.5 text-[13px] font-semibold transition-all flex items-center justify-center gap-2"
                  >
                    {forgotLoading ? 'Đang xử lý...' : 'Gửi mã OTP'}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleResetPassword} className="space-y-3.5 mt-4" noValidate>
                <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-3 text-[12px] text-emerald-300 flex items-start gap-2.5">
                  <span className="material-symbols-outlined text-emerald-400 text-base flex-shrink-0 mt-0.5">mark_email_read</span>
                  <div className="flex-1 min-w-0">
                    <span className="font-semibold text-emerald-200">Đã gửi mã OTP đến email:</span>
                    <div className="font-mono text-emerald-300 text-[13px] font-bold mt-0.5 truncate">{maskedEmailSent || forgotEmail}</div>
                    <div className="text-emerald-400/80 text-[11px] mt-1 leading-relaxed">
                      Vui lòng kiểm tra hộp thư đến (hoặc mục Spam/Rác) và nhập mã xác thực 6 số bên dưới.
                    </div>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-[11px] font-semibold text-white/45 uppercase tracking-wider">
                      Mã OTP (6 chữ số) <span className="text-[#ff682c]">*</span>
                    </label>
                    <button
                      type="button"
                      disabled={forgotLoading}
                      onClick={handleRequestOtp}
                      className="text-[11px] text-[#ff682c] hover:underline font-semibold disabled:opacity-50"
                    >
                      Gửi lại mã?
                    </button>
                  </div>
                  <input
                    type="text"
                    maxLength={6}
                    value={forgotOtp}
                    onChange={(e) => {
                      setForgotOtp(e.target.value)
                      if (forgotErrors.otp) setForgotErrors((prev) => ({ ...prev, otp: '' }))
                    }}
                    placeholder="123456"
                    className={`w-full rounded-lg py-2 pl-3 text-white text-[14px] font-mono tracking-widest outline-none ${forgotErrors.otp
                        ? 'bg-red-500/[0.06] border border-red-500/70 focus:border-red-400'
                        : 'bg-white/5 border border-white/12 focus:border-[#ff682c]'
                      }`}
                  />
                  {forgotErrors.otp && (
                    <p className="mt-1 text-[11px] text-red-400 flex items-center gap-1 font-medium">
                      <span className="material-symbols-outlined text-[13px]">error</span>
                      {forgotErrors.otp}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-white/45 uppercase tracking-wider mb-1.5">
                    Mật khẩu mới (tối thiểu 6 ký tự) <span className="text-[#ff682c]">*</span>
                  </label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value)
                      if (forgotErrors.newPassword) setForgotErrors((prev) => ({ ...prev, newPassword: '' }))
                    }}
                    placeholder="Nhập mật khẩu mới"
                    className={`w-full rounded-lg py-2 pl-3 text-white text-[13px] outline-none ${forgotErrors.newPassword
                        ? 'bg-red-500/[0.06] border border-red-500/70 focus:border-red-400'
                        : 'bg-white/5 border border-white/12 focus:border-[#ff682c]'
                      }`}
                  />
                  {forgotErrors.newPassword && (
                    <p className="mt-1 text-[11px] text-red-400 flex items-center gap-1 font-medium">
                      <span className="material-symbols-outlined text-[13px]">error</span>
                      {forgotErrors.newPassword}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-white/45 uppercase tracking-wider mb-1.5">
                    Xác nhận mật khẩu mới <span className="text-[#ff682c]">*</span>
                  </label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value)
                      if (forgotErrors.confirmPassword) setForgotErrors((prev) => ({ ...prev, confirmPassword: '' }))
                    }}
                    placeholder="Nhập lại mật khẩu mới"
                    className={`w-full rounded-lg py-2 pl-3 text-white text-[13px] outline-none ${forgotErrors.confirmPassword
                        ? 'bg-red-500/[0.06] border border-red-500/70 focus:border-red-400'
                        : 'bg-white/5 border border-white/12 focus:border-[#ff682c]'
                      }`}
                  />
                  {forgotErrors.confirmPassword && (
                    <p className="mt-1 text-[11px] text-red-400 flex items-center gap-1 font-medium">
                      <span className="material-symbols-outlined text-[13px]">error</span>
                      {forgotErrors.confirmPassword}
                    </p>
                  )}
                </div>

                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setForgotStep(1)}
                    className="bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg px-4 py-2.5 text-white/60 text-[13px] font-semibold transition-all"
                  >
                    Quay lại
                  </button>
                  <button
                    type="submit"
                    disabled={forgotLoading}
                    className="flex-1 bg-[#ff682c] hover:bg-[#e05520] text-white rounded-lg py-2.5 text-[13px] font-semibold transition-all flex items-center justify-center gap-2"
                  >
                    {forgotLoading ? 'Đang đổi...' : 'Xác nhận đổi mật khẩu'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-5 py-3.5 rounded-xl border border-white/10 bg-black/80 backdrop-blur-md text-white text-[13px] font-semibold shadow-2xl animate-bounce">
          <span className="material-symbols-outlined text-[18px]" style={{ color: toast.type === 'success' ? '#48bb78' : '#ff682c' }}>
            {toast.icon}
          </span>
          <span>{toast.msg}</span>
        </div>
      )}
    </div>
  )
}

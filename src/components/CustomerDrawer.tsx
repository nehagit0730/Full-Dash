import React, { useState, useEffect } from 'react';
import { Customer, Product, Order } from '../types';
import { getWishlistProductTitle } from '../utils/mediaUtils';
import { parseOrderTime } from '../utils';
import {
  X, Heart, MapPin, Package, ShoppingBag, Plus, Trash2, ShieldCheck,
  ArrowRight, Truck, RefreshCw, ChevronDown, LogOut, Loader2
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import SubscriptionIcon from './SubscriptionIcon';
import { signInWithGoogle } from '../lib/auth';
import { isProcessing, dispatchStage, dispatchLabel } from '../lib/orderStatus';
import { useRecaptcha } from '../hooks/useRecaptcha';

interface CustomerDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  customers: Customer[];
  loggedInCustomer: Customer | null;
  onLogin: (customer: Customer) => void;
  onLogout: () => void;
  onUpdateWishlist: (productId: string, action: 'add' | 'remove') => void;
  onAddToCart: (product: Product, quantity: number) => void;
  allProducts: Product[];
  orders: Order[];
  onAddAddress: (address: string) => void;
  onRemoveAddress: (index: number) => void;
  onOpenCart: () => void;
  initialTab?: 'orders' | 'addresses' | 'wishlist';
  onNavigateToPortal?: () => void;
}

export default function CustomerDrawer({
  isOpen,
  onClose,
  customers,
  loggedInCustomer,
  onLogin,
  onLogout,
  onUpdateWishlist,
  onAddToCart,
  allProducts,
  orders,
  onAddAddress,
  onRemoveAddress,
  onOpenCart,
  initialTab = 'orders',
  onNavigateToPortal
}: CustomerDrawerProps) {
  const [activeTab, setActiveTab] = useState<'orders' | 'addresses' | 'wishlist'>(initialTab);

  const { executeRecaptcha } = useRecaptcha();

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);
  const [authMode, setAuthMode] = useState<'login' | 'signup' | 'forgot' | 'reset' | 'verify'>('login');
  const [nameInput, setNameInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [resetTokenInput, setResetTokenInput] = useState('');
  const [verificationCodeInput, setVerificationCodeInput] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);

  const handleDirectGoogleSignIn = async () => {
    setIsGoogleLoading(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const res = await signInWithGoogle();
      if (res && res.customer) {
        localStorage.setItem('ps_logged_in_customer', JSON.stringify(res.customer));
        onLogin(res.customer);
        setSuccessMsg(`Signed in as ${res.customer.name || res.customer.email}!`);
      }
    } catch (err: any) {
      console.warn('[Google Auth Error]', err);
      if (err?.message?.includes('closed') || err?.message?.includes('cancelled')) {
        setErrorMsg('Google Sign-In was closed or cancelled. Please try again.');
      } else if (err?.message?.includes('blocked')) {
        setErrorMsg('Sign-In popup was blocked by browser. Please allow popups for this site.');
      } else {
        setErrorMsg(err?.message || 'Google Sign-In could not be completed.');
      }
    } finally {
      setIsGoogleLoading(false);
    }
  };
  
  // Addresses States
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [newStreetAddress, setNewStreetAddress] = useState('');

  // Expandable Order details Accordion
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (authMode === 'forgot') {
      if (!emailInput.trim()) {
        setErrorMsg('Please enter your email address.');
        return;
      }
      setIsSubmitting(true);
      try {
        const recaptchaToken = await executeRecaptcha('customer_forgot_password');
        const response = await fetch('/api/customers/forgot-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: emailInput.toLowerCase().trim(), recaptchaToken })
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Failed to send reset link.');
        setSuccessMsg('Password reset link & code dispatched to your email address via Resend!');
        setAuthMode('reset');
      } catch (err: any) {
        setErrorMsg(err.message || 'Server connection error.');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (authMode === 'reset') {
      if (!emailInput.trim() || !resetTokenInput.trim() || !passwordInput) {
        setErrorMsg('Please fill in your email, reset code/token, and new password.');
        return;
      }
      if (passwordInput !== confirmPasswordInput) {
        setErrorMsg('Passwords do not match.');
        return;
      }
      setIsSubmitting(true);
      try {
        const recaptchaToken = await executeRecaptcha('customer_reset_password');
        const response = await fetch('/api/customers/reset-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            token: resetTokenInput.trim(),
            email: emailInput.toLowerCase().trim(),
            newPassword: passwordInput,
            recaptchaToken
          })
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Password reset failed.');
        setSuccessMsg('Password successfully reset! You can now log in.');
        setAuthMode('login');
        setPasswordInput('');
        setConfirmPasswordInput('');
        setResetTokenInput('');
      } catch (err: any) {
        setErrorMsg(err.message || 'Server connection error.');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (authMode === 'verify') {
      if (!emailInput.trim() || !verificationCodeInput.trim()) {
        setErrorMsg('Please enter your email and the 6-digit verification code.');
        return;
      }
      setIsSubmitting(true);
      try {
        const response = await fetch('/api/customers/verify-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: emailInput.toLowerCase().trim(),
            code: verificationCodeInput.trim()
          })
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Email verification failed.');
        
        if (data.customer) {
          onLogin(data.customer);
          setSuccessMsg('Email address verified successfully!');
        } else {
          setSuccessMsg('Email verified successfully! Please log in.');
          setAuthMode('login');
        }
      } catch (err: any) {
        setErrorMsg(err.message || 'Server connection error.');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (authMode === 'signup') {
      if (!nameInput.trim()) {
        setErrorMsg('Please enter your full name.');
        return;
      }
      if (!phoneInput.trim()) {
        setErrorMsg('Mobile phone number is required.');
        return;
      }
    }
    if (!emailInput.trim()) {
      setErrorMsg('Please enter your email.');
      return;
    }
    if (!passwordInput) {
      setErrorMsg('Please enter your password.');
      return;
    }
    if (authMode === 'signup' && passwordInput !== confirmPasswordInput) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    
    setIsSubmitting(true);

    try {
      const email = emailInput.toLowerCase().trim();
      if (authMode === 'signup') {
        const recaptchaToken = await executeRecaptcha('customer_signup');
        const response = await fetch('/api/customers/signup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: nameInput.trim(), email, phone: phoneInput.trim(), password: passwordInput, recaptchaToken })
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Registration failed.');

        // Request 6-digit email verification code via Resend
        await fetch('/api/customers/request-verification', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, name: nameInput.trim() })
        }).catch(e => console.warn('Verification code send error:', e));

        setSuccessMsg(`Account created! A 6-digit verification code has been sent to ${email}.`);
        setAuthMode('verify');
      } else {
        const recaptchaToken = await executeRecaptcha('customer_login');
        const response = await fetch('/api/customers/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password: passwordInput, recaptchaToken })
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Authentication failed.');

        onLogin(data.customer);
        setErrorMsg('');
        setEmailInput('');
        setPasswordInput('');
        setNameInput('');
        setConfirmPasswordInput('');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Server connection error.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const myOrders = (loggedInCustomer && loggedInCustomer.email)
    ? orders
        .filter(o => o && o.customerEmail && o.customerEmail.toLowerCase() === (loggedInCustomer.email || '').toLowerCase())
        .sort((a, b) => parseOrderTime(b) - parseOrderTime(a))
    : [];

  const handleAddAddressSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStreetAddress.trim()) return;
    onAddAddress(newStreetAddress.trim());
    setNewStreetAddress('');
    setShowAddressForm(false);
  };

  const handleQuickLogin = async (cust: Customer) => {
    setEmailInput(cust.email);
    setPasswordInput('password123');
    
    setIsSubmitting(true);
    setErrorMsg('');

    try {
      const recaptchaToken = await executeRecaptcha('customer_login');
      const response = await fetch('/api/customers/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cust.email, password: 'password123', recaptchaToken })
      });

      const data = await response.json();
      if (response.ok) {
        onLogin(data.customer);
        setErrorMsg('');
        setEmailInput('');
        setPasswordInput('');
      } else {
        // Fallback to local state if server has any issue or doesn't have seed
        onLogin(cust);
      }
    } catch {
      onLogin(cust);
    } finally {
      setIsSubmitting(false);
    }
  };

  const toggleOrderExpand = (orderId: string) => {
    setExpandedOrderId(expandedOrderId === orderId ? null : orderId);
  };


  const resetMessages = () => { setErrorMsg(''); setSuccessMsg(''); };

  const firstName = (loggedInCustomer?.name || '').trim().split(/\s+/)[0] || 'there';
  const initials = (loggedInCustomer?.name || loggedInCustomer?.email || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(part => part.charAt(0).toUpperCase())
    .join('');

  const headerTitle = loggedInCustomer
    ? `Hello, ${firstName}`
    : authMode === 'signup'
    ? 'Create an account'
    : authMode === 'forgot'
    ? 'Forgot password'
    : authMode === 'reset'
    ? 'Reset password'
    : authMode === 'verify'
    ? 'Verify your email'
    : 'Welcome back';

  const headerSubtitle = loggedInCustomer
    ? 'Your orders, addresses and saved pieces, all in one place.'
    : authMode === 'signup'
    ? 'Join to track orders, save addresses and keep a wishlist.'
    : authMode === 'forgot'
    ? 'Enter your email and we will send you a reset code.'
    : authMode === 'reset'
    ? 'Enter the code from your email and choose a new password.'
    : authMode === 'verify'
    ? 'We sent a 6-digit code to your inbox.'
    : 'Sign in to view your orders and wishlist.';

  const inputClass =
    'w-full rounded-xl border border-line bg-white px-4 py-3 text-sm text-ink placeholder:text-stone/50 transition-colors focus:border-ink focus:outline-none focus:ring-0';
  const labelClass = 'mb-1.5 block text-[10px] font-medium uppercase tracking-[0.2em] text-stone';

  const statusPillClass = (status: Order['fulfillmentStatus']) => {
    const stage = dispatchStage(status);
    if (stage === 'exception') return 'bg-rose-50 text-rose-700 ring-rose-200';
    if (isProcessing(status)) return 'bg-amber-50 text-amber-800 ring-amber-200';
    return 'bg-emerald-50 text-emerald-700 ring-emerald-200';
  };

  const wishlistCount = Array.isArray(loggedInCustomer?.wishlist) ? loggedInCustomer!.wishlist.length : 0;

  const tabs: { id: 'orders' | 'addresses' | 'wishlist'; label: string; icon: typeof Package; count?: number }[] = [
    { id: 'orders', label: 'Orders', icon: Package, count: myOrders.length },
    { id: 'addresses', label: 'Addresses', icon: MapPin, count: loggedInCustomer?.addresses.length ?? 0 },
    { id: 'wishlist', label: 'Wishlist', icon: Heart, count: wishlistCount },
  ];

  return (
    <>
      <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 overflow-hidden">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3, ease: 'easeOut' }}
            className="absolute inset-0 bg-[#1f1a17]/40 backdrop-blur-sm cursor-pointer"
            onClick={onClose}
          />

          <div className="absolute inset-y-0 right-0 flex w-full max-w-[440px]">
            <motion.div
              id="customer-drawer-panel"
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 30, stiffness: 260 }}
              className="store relative z-10 flex h-full w-full flex-col bg-cream text-ink shadow-[0_0_60px_-15px_rgba(31,26,23,0.35)]"
            >
              {/* Header */}
              <div className="flex items-start justify-between gap-4 px-7 pt-7 pb-5">
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-[0.3em] text-clay">My account</p>
                  <h2 className="font-display mt-2 truncate text-[32px] leading-none text-ink">{headerTitle}</h2>
                  <p className="mt-2 text-[13px] leading-relaxed text-stone">{headerSubtitle}</p>
                </div>
                <button
                  onClick={onClose}
                  className="shrink-0 rounded-full border border-line p-2 text-stone transition-colors hover:border-ink hover:text-ink cursor-pointer"
                  title="Close"
                  aria-label="Close account drawer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
                {!loggedInCustomer ? (
                  /* GUEST PANEL */
                  <div className="px-7 pb-8">
                    {(authMode === 'login' || authMode === 'signup') && (
                      <>
                        {/* Sign in / Create account switch */}
                        <div className="relative grid grid-cols-2 border-b border-line">
                          {(['login', 'signup'] as const).map(mode => (
                            <button
                              key={mode}
                              type="button"
                              onClick={() => { setAuthMode(mode); resetMessages(); }}
                              className={`relative pb-3 text-[11px] uppercase tracking-[0.22em] transition-colors cursor-pointer ${
                                authMode === mode ? 'text-ink' : 'text-stone hover:text-ink'
                              }`}
                            >
                              {mode === 'login' ? 'Sign in' : 'Create account'}
                              {authMode === mode && (
                                <motion.span
                                  layoutId="cd-auth-underline"
                                  className="absolute inset-x-0 -bottom-px h-px bg-ink"
                                />
                              )}
                            </button>
                          ))}
                        </div>

                        <button
                          type="button"
                          onClick={handleDirectGoogleSignIn}
                          disabled={isGoogleLoading || isSubmitting}
                          className="mt-6 flex w-full items-center justify-center gap-3 rounded-full border border-line bg-white px-4 py-3 text-[13px] text-ink transition-colors hover:border-ink disabled:opacity-50 cursor-pointer"
                        >
                          {isGoogleLoading ? (
                            <Loader2 className="h-4 w-4 animate-spin text-stone" />
                          ) : (
                            <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                              <path fill="#FBBC05" d="M5.84 14.1c-.22-.66-.35-1.36-.35-2.1s.13-1.44.35-2.1V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.62z" />
                              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                            </svg>
                          )}
                          <span>{isGoogleLoading ? 'Connecting…' : 'Continue with Google'}</span>
                        </button>

                        <div className="my-6 flex items-center gap-4">
                          <span className="h-px flex-1 bg-line" />
                          <span className="text-[10px] uppercase tracking-[0.3em] text-stone">or</span>
                          <span className="h-px flex-1 bg-line" />
                        </div>
                      </>
                    )}

                    {(authMode === 'forgot' || authMode === 'reset' || authMode === 'verify') && (
                      <button
                        type="button"
                        onClick={() => { setAuthMode('login'); resetMessages(); }}
                        className="mb-6 inline-flex items-center gap-1.5 text-[11px] uppercase tracking-[0.2em] text-stone transition-colors hover:text-ink cursor-pointer"
                      >
                        <ArrowRight className="h-3.5 w-3.5 rotate-180" />
                        Back to sign in
                      </button>
                    )}

                    <form onSubmit={handleLoginSubmit} className="space-y-4">
                      {authMode === 'signup' && (
                        <>
                          <div>
                            <label className={labelClass}>Full name</label>
                            <input
                              type="text"
                              autoComplete="name"
                              placeholder="Your name"
                              value={nameInput}
                              onChange={(e) => setNameInput(e.target.value)}
                              className={inputClass}
                              required
                            />
                          </div>
                          <div>
                            <label className={labelClass}>Phone number</label>
                            <input
                              type="tel"
                              autoComplete="tel"
                              placeholder="+44 7700 900077"
                              value={phoneInput}
                              onChange={(e) => setPhoneInput(e.target.value)}
                              className={inputClass}
                              required
                            />
                          </div>
                        </>
                      )}

                      <div>
                        <label className={labelClass}>Email</label>
                        <input
                          type="email"
                          autoComplete="email"
                          placeholder="you@example.com"
                          value={emailInput}
                          onChange={(e) => setEmailInput(e.target.value)}
                          className={inputClass}
                          required
                        />
                      </div>

                      {authMode === 'verify' && (
                        <div>
                          <label className={labelClass}>Verification code</label>
                          <input
                            type="text"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            placeholder="••••••"
                            value={verificationCodeInput}
                            onChange={(e) => setVerificationCodeInput(e.target.value)}
                            className={`${inputClass} text-center font-mono text-lg tracking-[0.5em]`}
                            required
                          />
                          <p className="mt-2 text-[12px] text-stone">Check your inbox (and spam folder) for the code.</p>
                        </div>
                      )}

                      {authMode === 'reset' && (
                        <div>
                          <label className={labelClass}>Reset code</label>
                          <input
                            type="text"
                            placeholder="e.g. A3F8B2C1"
                            value={resetTokenInput}
                            onChange={(e) => setResetTokenInput(e.target.value)}
                            className={`${inputClass} font-mono tracking-widest`}
                            required
                          />
                        </div>
                      )}

                      {(authMode === 'login' || authMode === 'signup' || authMode === 'reset') && (
                        <div>
                          <div className="flex items-baseline justify-between">
                            <label className={labelClass}>{authMode === 'reset' ? 'New password' : 'Password'}</label>
                            {authMode === 'login' && (
                              <button
                                type="button"
                                onClick={() => { setAuthMode('forgot'); resetMessages(); }}
                                className="text-[12px] text-clay underline-offset-4 transition-colors hover:text-clay-dark hover:underline cursor-pointer"
                              >
                                Forgot?
                              </button>
                            )}
                          </div>
                          <input
                            type="password"
                            autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
                            placeholder="••••••••"
                            value={passwordInput}
                            onChange={(e) => setPasswordInput(e.target.value)}
                            className={inputClass}
                            required
                          />
                        </div>
                      )}

                      {(authMode === 'signup' || authMode === 'reset') && (
                        <div>
                          <label className={labelClass}>Confirm password</label>
                          <input
                            type="password"
                            autoComplete="new-password"
                            placeholder="••••••••"
                            value={confirmPasswordInput}
                            onChange={(e) => setConfirmPasswordInput(e.target.value)}
                            className={inputClass}
                            required
                          />
                        </div>
                      )}

                      {successMsg && (
                        <div className="rounded-xl bg-emerald-50 px-4 py-3 text-[13px] text-emerald-800 ring-1 ring-emerald-200">
                          {successMsg}
                        </div>
                      )}
                      {errorMsg && (
                        <div className="rounded-xl bg-rose-50 px-4 py-3 text-[13px] text-rose-700 ring-1 ring-rose-200">
                          {errorMsg}
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={isSubmitting}
                        className="mt-2 flex w-full items-center justify-center gap-2 rounded-full bg-ink px-4 py-3.5 text-[11px] uppercase tracking-[0.25em] text-cream transition-colors hover:bg-clay-dark disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
                      >
                        {isSubmitting ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            <span>Please wait</span>
                          </>
                        ) : (
                          <span>
                            {authMode === 'login'
                              ? 'Sign in'
                              : authMode === 'signup'
                              ? 'Create account'
                              : authMode === 'forgot'
                              ? 'Send reset code'
                              : authMode === 'reset'
                              ? 'Update password'
                              : 'Verify email'}
                          </span>
                        )}
                      </button>

                      {authMode === 'forgot' && (
                        <p className="text-center text-[12px] text-stone">
                          Already have a code?{' '}
                          <button
                            type="button"
                            onClick={() => { setAuthMode('reset'); setErrorMsg(''); }}
                            className="text-clay underline-offset-4 hover:underline cursor-pointer"
                          >
                            Enter it here
                          </button>
                        </p>
                      )}
                    </form>
                  </div>
                ) : (
                  /* SIGNED-IN PANEL */
                  <div className="flex flex-1 flex-col">
                    {/* Profile card */}
                    <div className="px-7">
                      <div className="rounded-2xl border border-line bg-white p-5">
                        <div className="flex items-center gap-4">
                          <div className="font-display flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-blush text-2xl text-clay-dark">
                            {initials}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[15px] text-ink">{loggedInCustomer.name}</p>
                            <p className="truncate text-[12px] text-stone">{loggedInCustomer.email}</p>
                          </div>
                          <button
                            onClick={onLogout}
                            className="shrink-0 rounded-full p-2 text-stone transition-colors hover:bg-sand hover:text-ink cursor-pointer"
                            title="Sign out"
                            aria-label="Sign out"
                          >
                            <LogOut className="h-4 w-4" />
                          </button>
                        </div>

                        <div className="mt-5 grid grid-cols-3 divide-x divide-line border-t border-line pt-4 text-center">
                          <div className="px-1">
                            <p className="font-display text-2xl leading-none text-ink">{loggedInCustomer.ordersCount ?? myOrders.length}</p>
                            <p className="mt-1.5 text-[9px] uppercase tracking-[0.2em] text-stone">Orders</p>
                          </div>
                          <div className="px-1">
                            <p className="font-display text-2xl leading-none text-ink">
                              ₹{Number((loggedInCustomer as any).totalSpent ?? loggedInCustomer.amountSpent ?? 0).toFixed(0)}
                            </p>
                            <p className="mt-1.5 text-[9px] uppercase tracking-[0.2em] text-stone">Spent</p>
                          </div>
                          <div className="min-w-0 px-1">
                            <p className="font-display truncate text-2xl leading-none text-ink">{loggedInCustomer.subscriptionStatus || '—'}</p>
                            <p className="mt-1.5 text-[9px] uppercase tracking-[0.2em] text-stone">Plan</p>
                          </div>
                        </div>
                      </div>

                      {onNavigateToPortal && (
                        <button
                          onClick={onNavigateToPortal}
                          className="group mt-3 flex w-full items-center justify-between rounded-full border border-ink px-5 py-3 text-[11px] uppercase tracking-[0.22em] text-ink transition-colors hover:bg-ink hover:text-cream cursor-pointer"
                        >
                          <span>View full account</span>
                          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                        </button>
                      )}
                    </div>

                    {/* Tabs */}
                    <div className="sticky top-0 z-10 mt-6 bg-cream px-7">
                      <div className="grid grid-cols-3 border-b border-line">
                        {tabs.map(tab => {
                          const Icon = tab.icon;
                          const active = activeTab === tab.id;
                          return (
                            <button
                              key={tab.id}
                              onClick={() => setActiveTab(tab.id)}
                              className={`relative flex items-center justify-center gap-1.5 pb-3 pt-1 text-[11px] uppercase tracking-[0.18em] transition-colors cursor-pointer ${
                                active ? 'text-ink' : 'text-stone hover:text-ink'
                              }`}
                            >
                              <Icon className="h-3.5 w-3.5" />
                              <span>{tab.label}</span>
                              {!!tab.count && (
                                <span className={`rounded-full px-1.5 text-[10px] leading-4 tracking-normal ${active ? 'bg-ink text-cream' : 'bg-sand text-stone'}`}>
                                  {tab.count}
                                </span>
                              )}
                              {active && (
                                <motion.span layoutId="cd-tab-underline" className="absolute inset-x-0 -bottom-px h-px bg-ink" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex-1 space-y-3 px-7 py-5">
                      {/* ORDERS */}
                      {activeTab === 'orders' && (
                        myOrders.length === 0 ? (
                          <EmptyState
                            icon={<ShoppingBag className="h-6 w-6" />}
                            title="No orders yet"
                            body="When you place an order, you can follow it here from checkout to your door."
                          />
                        ) : (
                          myOrders.map((order) => {
                            const isExpanded = expandedOrderId === order.id;
                            const isSubOrder = Boolean(
                              order.isSubscription ||
                              (Array.isArray(order.tags) && order.tags.some(t => t && t.toLowerCase().includes('subscription'))) ||
                              (Array.isArray(order.items) && order.items.some((i: any) =>
                                i && (i.isSubscription || String(i.productId || '').startsWith('sub-pack'))
                              ))
                            );
                            const itemCount = order.items.reduce((acc, i) => acc + i.quantity, 0);

                            return (
                              <div key={order.id} className="overflow-hidden rounded-2xl border border-line bg-white transition-shadow hover:shadow-[0_8px_24px_-12px_rgba(31,26,23,0.18)]">
                                <button
                                  type="button"
                                  onClick={() => toggleOrderExpand(order.id)}
                                  className="flex w-full items-center gap-3 p-4 text-left cursor-pointer"
                                  aria-expanded={isExpanded}
                                >
                                  <div className="flex -space-x-3">
                                    {order.items.slice(0, 3).map((item, i) => {
                                      const p = allProducts.find(pr => pr.id === item.productId);
                                      const src = p?.image || item.image;
                                      return src ? (
                                        <img
                                          key={i}
                                          src={src}
                                          alt=""
                                          referrerPolicy="no-referrer"
                                          className="h-11 w-11 rounded-xl border-2 border-white bg-sand object-cover"
                                        />
                                      ) : (
                                        <span key={i} className="flex h-11 w-11 items-center justify-center rounded-xl border-2 border-white bg-sand text-stone">
                                          <Package className="h-4 w-4" />
                                        </span>
                                      );
                                    })}
                                  </div>

                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-2">
                                      <span className="truncate text-[13px] text-ink">{order.id}</span>
                                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] ring-1 ${statusPillClass(order.fulfillmentStatus)}`}>
                                        {dispatchLabel(order.fulfillmentStatus)}
                                      </span>
                                    </div>
                                    <p className="mt-0.5 text-[12px] text-stone">
                                      {order.date} · {itemCount} {itemCount === 1 ? 'item' : 'items'}
                                    </p>
                                  </div>

                                  <div className="flex shrink-0 items-center gap-2">
                                    <span className="text-[14px] text-ink">₹{Number(order.total || 0).toFixed(2)}</span>
                                    <ChevronDown className={`h-4 w-4 text-stone transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                                  </div>
                                </button>

                                {(isSubOrder || (Array.isArray(order.tags) && order.tags.includes('Withdrawal Requested'))) && (
                                  <div className="-mt-1 flex flex-wrap gap-1.5 px-4 pb-3">
                                    {isSubOrder && (
                                      <span className="inline-flex items-center gap-1 rounded-full bg-ink px-2 py-0.5 text-[10px] text-cream">
                                        <RefreshCw className="h-2.5 w-2.5" />
                                        Subscription
                                      </span>
                                    )}
                                    {Array.isArray(order.tags) && order.tags.includes('Withdrawal Requested') && (
                                      <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] text-rose-700 ring-1 ring-rose-200">
                                        Withdrawal requested
                                      </span>
                                    )}
                                  </div>
                                )}

                                <AnimatePresence initial={false}>
                                  {isExpanded && (
                                    <motion.div
                                      initial={{ height: 0, opacity: 0 }}
                                      animate={{ height: 'auto', opacity: 1 }}
                                      exit={{ height: 0, opacity: 0 }}
                                      transition={{ duration: 0.25, ease: 'easeOut' }}
                                      className="overflow-hidden"
                                    >
                                      <div className="space-y-5 border-t border-line bg-cream/40 p-4">
                                        {/* Tracking timeline */}
                                        <div>
                                          <p className="mb-3 flex items-center gap-1.5 text-[10px] uppercase tracking-[0.2em] text-stone">
                                            <Truck className="h-3.5 w-3.5" /> Tracking
                                          </p>
                                          {(() => {
                                            const stage = dispatchStage(order.fulfillmentStatus);
                                            const isUnfulfilled = stage === 'processing';
                                            const isFulfilled = stage === 'dispatched';
                                            const isDelivered = stage === 'delivered';
                                            const steps = [
                                              { label: 'Placed', active: false, completed: true, date: order.date },
                                              { label: 'Processing', active: isUnfulfilled, completed: !isUnfulfilled, date: isUnfulfilled ? 'In progress' : 'Done' },
                                              { label: 'Dispatched', active: isFulfilled, completed: isDelivered, date: isUnfulfilled ? 'Pending' : isFulfilled ? 'On its way' : 'Done' },
                                              { label: 'Delivered', active: false, completed: isDelivered, date: isDelivered ? 'Delivered' : 'Pending' },
                                            ];
                                            return (
                                              <ol className="relative grid grid-cols-4">
                                                <span className="absolute left-[12.5%] right-[12.5%] top-[5px] h-px bg-line" />
                                                {steps.map((step) => (
                                                  <li key={step.label} className="relative flex flex-col items-center text-center">
                                                    <span className={`relative z-10 h-[11px] w-[11px] rounded-full border-2 ${
                                                      step.completed
                                                        ? 'border-clay bg-clay'
                                                        : step.active
                                                        ? 'border-clay bg-cream ring-4 ring-clay/15'
                                                        : 'border-line bg-white'
                                                    }`} />
                                                    <span className={`mt-2 text-[11px] ${step.completed || step.active ? 'text-ink' : 'text-stone/70'}`}>{step.label}</span>
                                                    <span className="mt-0.5 text-[10px] text-stone">{step.date}</span>
                                                  </li>
                                                ))}
                                              </ol>
                                            );
                                          })()}
                                        </div>

                                        {(order.destination || order.deliveryMethod) && (
                                          <div className="grid grid-cols-2 gap-3 text-[12px]">
                                            {order.destination && (
                                              <div>
                                                <p className="text-[10px] uppercase tracking-[0.2em] text-stone">Ship to</p>
                                                <p className="mt-1 text-ink">{order.destination}</p>
                                              </div>
                                            )}
                                            {order.deliveryMethod && (
                                              <div>
                                                <p className="text-[10px] uppercase tracking-[0.2em] text-stone">Delivery</p>
                                                <p className="mt-1 text-ink">{order.deliveryMethod}</p>
                                              </div>
                                            )}
                                          </div>
                                        )}

                                        {/* Items */}
                                        <div>
                                          <p className="mb-2 text-[10px] uppercase tracking-[0.2em] text-stone">Items</p>
                                          <ul className="divide-y divide-line rounded-xl border border-line bg-white">
                                            {order.items.map((item, idx) => {
                                              const matchingProduct = allProducts.find(p => p.id === item.productId);
                                              const isSubPack = !!item.productId && item.productId.includes('sub-pack');
                                              return (
                                                <li key={idx} className="flex items-center gap-3 p-3">
                                                  {isSubPack ? (
                                                    <SubscriptionIcon planName={item.productTitle} className="!h-10 !w-10 rounded-lg" />
                                                  ) : (
                                                    <img
                                                      src={matchingProduct?.image || item.image}
                                                      className="h-10 w-10 shrink-0 rounded-lg bg-sand object-cover"
                                                      alt=""
                                                      referrerPolicy="no-referrer"
                                                    />
                                                  )}
                                                  <div className="min-w-0 flex-1">
                                                    <p className="truncate text-[13px] text-ink">{item.productTitle}</p>
                                                    <p className="text-[11px] text-stone">{item.quantity} × ₹{Number(item.price || 0).toFixed(2)}</p>
                                                  </div>
                                                  <span className="shrink-0 text-[13px] text-ink">
                                                    ₹{Number((item.price || 0) * (item.quantity || 1)).toFixed(2)}
                                                  </span>
                                                </li>
                                              );
                                            })}
                                          </ul>
                                        </div>
                                      </div>
                                    </motion.div>
                                  )}
                                </AnimatePresence>
                              </div>
                            );
                          })
                        )
                      )}

                      {/* ADDRESSES */}
                      {activeTab === 'addresses' && (
                        <>
                          {loggedInCustomer.addresses.length === 0 && !showAddressForm && (
                            <EmptyState
                              icon={<MapPin className="h-6 w-6" />}
                              title="No saved addresses"
                              body="Save an address to check out faster next time."
                            />
                          )}

                          {loggedInCustomer.addresses.map((address, idx) => (
                            <div key={idx} className="group flex items-start gap-3 rounded-2xl border border-line bg-white p-4">
                              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sand text-clay">
                                <MapPin className="h-4 w-4" />
                              </span>
                              <div className="min-w-0 flex-1">
                                {idx === 0 && (
                                  <span className="mb-1 inline-block rounded-full bg-blush px-2 py-0.5 text-[10px] uppercase tracking-[0.15em] text-clay-dark">
                                    Default
                                  </span>
                                )}
                                <p className="text-[13px] leading-relaxed text-ink">{address}</p>
                              </div>
                              {idx > 0 && (
                                <button
                                  onClick={() => onRemoveAddress(idx)}
                                  className="shrink-0 rounded-full p-1.5 text-stone opacity-60 transition-all hover:bg-rose-50 hover:text-rose-600 group-hover:opacity-100 cursor-pointer"
                                  title="Remove address"
                                  aria-label="Remove address"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          ))}

                          <AnimatePresence initial={false}>
                            {showAddressForm ? (
                              <motion.form
                                key="address-form"
                                initial={{ opacity: 0, y: -6 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: -6 }}
                                onSubmit={handleAddAddressSubmit}
                                className="space-y-3 rounded-2xl border border-line bg-white p-4"
                              >
                                <label className={labelClass}>New address</label>
                                <textarea
                                  rows={3}
                                  autoFocus
                                  placeholder="Street, city, postcode, country"
                                  value={newStreetAddress}
                                  onChange={(e) => setNewStreetAddress(e.target.value)}
                                  className={`${inputClass} resize-none`}
                                  required
                                />
                                <div className="flex justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setShowAddressForm(false)}
                                    className="rounded-full px-4 py-2 text-[11px] uppercase tracking-[0.2em] text-stone transition-colors hover:text-ink cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="submit"
                                    className="rounded-full bg-ink px-5 py-2 text-[11px] uppercase tracking-[0.2em] text-cream transition-colors hover:bg-clay-dark cursor-pointer"
                                  >
                                    Save
                                  </button>
                                </div>
                              </motion.form>
                            ) : (
                              <button
                                key="address-add"
                                onClick={() => setShowAddressForm(true)}
                                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-line py-4 text-[11px] uppercase tracking-[0.2em] text-stone transition-colors hover:border-ink hover:text-ink cursor-pointer"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                Add address
                              </button>
                            )}
                          </AnimatePresence>
                        </>
                      )}

                      {/* WISHLIST */}
                      {activeTab === 'wishlist' && (
                        wishlistCount === 0 ? (
                          <EmptyState
                            icon={<Heart className="h-6 w-6" />}
                            title="Your wishlist is empty"
                            body="Tap the heart on any product to save it here for later."
                          />
                        ) : (
                          <div className="grid grid-cols-1 gap-3">
                            {(loggedInCustomer.wishlist || []).map((productId, wIdx) => {
                              const pidStr = String(productId || '').trim().toLowerCase();
                              const prod = allProducts.find(p => p && (
                                String(p.id || '').toLowerCase() === pidStr ||
                                (p.slug && String(p.slug).toLowerCase() === pidStr) ||
                                (p.title && String(p.title).toLowerCase() === pidStr) ||
                                (p.concreteVariantId && String(p.concreteVariantId).toLowerCase() === pidStr) ||
                                (p.concreteVariants && p.concreteVariants.some(v => v && ((v.id && String(v.id || '').toLowerCase() === pidStr) || (v.name && String(v.name || '').toLowerCase() === pidStr))))
                              ));
                              if (!prod) return null;
                              const displayTitle = getWishlistProductTitle(prod, String(productId));

                              return (
                                <div key={`cd-wish-${prod.id}-${wIdx}`} className="group flex gap-4 rounded-2xl border border-line bg-white p-3">
                                  <img
                                    src={prod.image}
                                    className="h-24 w-20 shrink-0 rounded-xl bg-sand object-cover"
                                    alt=""
                                    referrerPolicy="no-referrer"
                                  />
                                  <div className="flex min-w-0 flex-1 flex-col py-0.5">
                                    {prod.vendor && (
                                      <p className="text-[10px] uppercase tracking-[0.2em] text-stone">{prod.vendor}</p>
                                    )}
                                    <p className="font-display mt-0.5 line-clamp-2 text-[18px] leading-tight text-ink" title={displayTitle}>{displayTitle}</p>
                                    <p className="mt-1 text-[13px] text-ink">₹{Number(prod.price || 0).toFixed(2)}</p>
                                    <div className="mt-auto flex items-center gap-2 pt-2">
                                      <button
                                        onClick={() => {
                                          onAddToCart(prod, 1);
                                          onClose();
                                          setTimeout(() => { onOpenCart(); }, 350);
                                        }}
                                        className="flex items-center gap-1.5 rounded-full bg-ink px-3.5 py-1.5 text-[10px] uppercase tracking-[0.18em] text-cream transition-colors hover:bg-clay-dark cursor-pointer"
                                      >
                                        <ShoppingBag className="h-3 w-3" /> Add to bag
                                      </button>
                                      <button
                                        onClick={() => onUpdateWishlist(String(productId), 'remove')}
                                        className="rounded-full p-1.5 text-stone transition-colors hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                                        title="Remove from wishlist"
                                        aria-label="Remove from wishlist"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="flex items-center justify-center gap-1.5 border-t border-line px-7 py-4 text-[11px] text-stone select-none">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Secure, encrypted session</span>
              </div>
            </motion.div>
          </div>
        </div>
      )}
    </AnimatePresence>
    </>
  );
}

function EmptyState({ icon, title, body }: { icon: React.ReactNode; title: string; body: string }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-sand text-clay">{icon}</span>
      <p className="font-display mt-4 text-2xl text-ink">{title}</p>
      <p className="mt-1.5 max-w-[240px] text-[13px] leading-relaxed text-stone">{body}</p>
    </div>
  );
}

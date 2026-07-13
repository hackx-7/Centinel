import { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import { Wallet, Send, Plus, ArrowRightLeft, History, LogOut, Lock, Sparkles, X, CheckCircle, AlertCircle, User, Copy, MessageSquare, Loader2, ChevronDown, Sun, Moon } from 'lucide-react';
axios.defaults.baseURL = 'http://localhost:3000/api/v1';

function App() {
  const [token, setToken] = useState(localStorage.getItem('token') || '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isRegistering, setIsRegistering] = useState(true);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [pin, setPin] = useState('');
  const [registering, setRegistering] = useState(false);
  const [loggingIn, setLoggingIn] = useState(false);

  const [balance, setBalance] = useState(0);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(false);

  const [insights, setInsights] = useState(null);
  const [loadingAi, setLoadingAi] = useState(false);

  const [showOtpModal, setShowOtpModal] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [pendingTransfer, setPendingTransfer] = useState(null);

  const [toast, setToast] = useState(null); 
  const [showFundModal, setShowFundModal] = useState(false);
  const [fundAmount, setFundAmount] = useState('');

  const [showTransferModal, setShowTransferModal] = useState(false);
  const [transferReceiverId, setTransferReceiverId] = useState('');
  const [transferAmount, setTransferAmount] = useState('');
  const [transferNote, setTransferNote] = useState('');
  const [isTransferring, setIsTransferring] = useState(false);
  const [transferError, setTransferError] = useState('');
  const [pinError, setPinError] = useState('');
  const [showAllTx, setShowAllTx] = useState(false);
  const [showAllRecipients, setShowAllRecipients] = useState(false);

  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [isLightMode, setIsLightMode] = useState(() => localStorage.getItem('theme') === 'light');

  useEffect(() => {
    if (!isLightMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    localStorage.setItem('theme', isLightMode ? 'light' : 'dark');
  }, [isLightMode]);

  // ── Natural Language Bar state ────────────────────────────────────────────
  const [nlCommand, setNlCommand] = useState('');
  const [nlLoading, setNlLoading] = useState(false);
  const [nlStatus, setNlStatus] = useState(null); // null | 'NEED_INFO' | 'AMBIGUOUS_RECIPIENT' | 'RECIPIENT_NOT_FOUND' | 'UNKNOWN'
  const [nlMessage, setNlMessage] = useState('');
  const [nlInputHint, setNlInputHint] = useState('');
  // When AMBIGUOUS_RECIPIENT: holds the pending amount/notes + match list
  const [nlAmbiguous, setNlAmbiguous] = useState(null);
  // READY: confirmation modal payload
  const [showNlConfirm, setShowNlConfirm] = useState(false);
  const [nlAction, setNlAction] = useState(null); // { type, recipient_id, recipient_name, amount, notes }
  const [nlConfirming, setNlConfirming] = useState(false);

  const resetNl = () => {
    setNlStatus(null);
    setNlMessage('');
    setNlInputHint('');
    setNlAmbiguous(null);
    setShowNlConfirm(false);
    setNlAction(null);
    setNlCommand('');
  };

  const TRANSFER_MESSAGES = [
    "AI is analyzing this transaction...",
    "Scanning for suspicious patterns...",
    "Checking against your transaction history...",
    "Almost there — performing final security checks..."
  ];
  const [transferStatusIndex, setTransferStatusIndex] = useState(0);

  useEffect(() => {
    if (!isTransferring) return;
    setTransferStatusIndex(0);
    const interval = setInterval(() => {
      setTransferStatusIndex(prev => (prev + 1) % TRANSFER_MESSAGES.length);
    }, 1500);
    return () => clearInterval(interval);
  }, [isTransferring]);

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3000);
  };

  // ── Natural Language command handler ─────────────────────────────────────
  const handleNlCommand = async (e) => {
    e.preventDefault();
    if (!nlCommand.trim() || nlLoading) return;
    setNlStatus(null);
    setNlMessage('');
    setNlInputHint('');
    setNlAmbiguous(null);
    setNlLoading(true);
    try {
      const res = await axios.post('/command', { text: nlCommand }, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = res.data;

      if (data.status === 'READY') {
        setNlAction(data.action);
        setShowNlConfirm(true);
      } else if (data.status === 'AMBIGUOUS_RECIPIENT') {
        setNlAmbiguous(data);
        setNlStatus('AMBIGUOUS_RECIPIENT');
      } else if (data.status === 'NEED_INFO') {
        setNlStatus('NEED_INFO');
        setNlMessage(data.message);
        setNlInputHint(data.missing === 'amount' ? 'e.g. ₹500' : 'e.g. Send ₹30 to Alex');
      } else if (data.status === 'VIEW_HISTORY') {
        setNlStatus('VIEW_HISTORY');
        setNlMessage('Scrolling to your transaction history...');
        setTimeout(() => {
          document.getElementById('tx-section')?.scrollIntoView({ behavior: 'smooth' });
          resetNl();
        }, 1200);
      } else {
        setNlStatus('UNKNOWN');
        setNlMessage(data.message || "Sorry, I didn't understand that.");
      }
    } catch (err) {
      setNlStatus('UNKNOWN');
      setNlMessage(err.response?.data?.error || 'Something went wrong. Please try again.');
    } finally {
      setNlLoading(false);
    }
  };

  // When user picks one of the ambiguous recipients
  const handleAmbiguousPick = (match) => {
    setNlAction({
      type: 'TRANSFER',
      recipient_id: match.id,
      recipient_name: match.name,
      recipient_email: match.email,
      amount: nlAmbiguous.amount,
      notes: nlAmbiguous.notes || null,
    });
    setNlAmbiguous(null);
    setNlStatus(null);
    setShowNlConfirm(true);
  };

  // Final confirmation — calls existing secure /wallet/transfer endpoint
  const confirmNlTransfer = async () => {
    if (!nlAction || nlConfirming) return;
    const amountInPaise = Math.round(nlAction.amount * 100);

    if (amountInPaise > balance) {
      showToast('Insufficient balance for this transfer.', 'error');
      setShowNlConfirm(false);
      return;
    }

    setNlConfirming(true);
    try {
      await axios.post('/wallet/transfer', {
        receiverUserId: nlAction.recipient_id,
        amount: amountInPaise,
        note: nlAction.notes || undefined,
      }, { headers: { Authorization: `Bearer ${token}` } });

      showToast(`Sent ${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(nlAction.amount)} to ${nlAction.recipient_name}`);
      setShowNlConfirm(false);
      resetNl();
      setTimeout(() => window.location.reload(), 1000);
    } catch (error) {
      if (error.response?.status === 403 && error.response?.data?.error === 'STEP_UP_REQUIRED') {
        // Escalate to step-up — pre-fill the pending transfer from NL action
        setPendingTransfer({
          receiverUserId: nlAction.recipient_id,
          amount: amountInPaise,
          note: nlAction.notes,
          displayAmount: nlAction.amount,
        });
        setShowNlConfirm(false);
        setShowOtpModal(true);
      } else {
        showToast(error.response?.data?.error || 'Transfer failed.', 'error');
        setShowNlConfirm(false);
      }
    } finally {
      setNlConfirming(false);
    }
  };

  const parseJwt = (token) => {
    try {
      return JSON.parse(atob(token.split('.')[1]));
    } catch (e) {
      return null;
    }
  };
  const tokenData = token ? parseJwt(token) : null;
  const userId = tokenData?.userId || 'Unknown';

  const handleCopyId = () => {
    navigator.clipboard.writeText(userId);
    showToast('Account ID copied to clipboard');
    setShowProfileMenu(false);
  };

  const fetchInsights = async () => {
    setLoadingAi(true);
    try {
      const res = await axios.get('/insights', {
        headers: { Authorization: `Bearer ${token}` }
      });
      setInsights(res.data);
    } catch (err) {
      showToast('Could not wake up the AI advisor!', 'error');
    } finally {
      setLoadingAi(false);
    }
  };

  // Reset stale data whenever the authenticated user changes
  useEffect(() => {
    setBalance(0);
    setTransactions([]);
    setInsights(null);
    setShowProfileMenu(false);
  }, [token]);

  const handleRegister = async (e) => {
    e.preventDefault();
    if (!/^\d{4}$/.test(pin)) {
      showToast('PIN must be exactly 4 digits', 'error');
      return;
    }
    setRegistering(true);
    try {
      const res = await axios.post('/auth/register', { firstName, lastName, email, password, pin });
      const newToken = res.data.token;
      setToken(newToken);
      localStorage.setItem('token', newToken);
      showToast('Welcome to Centinel!');
    } catch (error) {
      const msg = error.response?.data?.error;
      if (msg === 'EMAIL_TAKEN') {
        showToast('An account with this email already exists. Please sign in.', 'error');
        setIsRegistering(false);
      } else {
        showToast(msg || 'Registration failed. Please try again.', 'error');
      }
    } finally {
      setRegistering(false);
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoggingIn(true);
    try {
      const res = await axios.post('/auth/login', { email, password });
      const newToken = res.data.token;
      setToken(newToken);
      localStorage.setItem('token', newToken);
      showToast('Login successful');
    } catch (error) {
      showToast('Login failed. Check your email and password.', 'error');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = () => {
    setToken('');
    localStorage.removeItem('token');
    setShowProfileMenu(false);
    showToast('Logged out');
  };

  const submitFund = async (e) => {
    e.preventDefault();
    const amountInRupees = parseFloat(fundAmount);
    if (isNaN(amountInRupees) || amountInRupees <= 0) {
      return showToast('Invalid amount', 'error');
    }
    const amountInPaise = Math.round(amountInRupees * 100);

    try {
      const orderRes = await axios.post('/wallet/create-razorpay-order',
        { amount: amountInPaise },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      setShowFundModal(false);
      setFundAmount('');

      const options = {
        key: "rzp_test_TCwxLXQ6KGjN8B",
        amount: orderRes.data.amount,
        currency: orderRes.data.currency,
        name: "Centinel Vault",
        description: "Add funds to your wallet",
        order_id: orderRes.data.id,
        theme: { color: "#2563EB" },
        handler: async function (response) {
          try {
            await axios.post('/wallet/verify-payment', {
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
              amount: amountInPaise
            }, { headers: { Authorization: `Bearer ${token}` } });
            showToast(`Successfully funded ₹${amountInRupees}`);
            setTimeout(() => window.location.reload(), 1000);
          } catch (err) {
            showToast("Payment failed verification!", 'error');
          }
        }
      };
      const rzp = new window.Razorpay(options);
      rzp.open();
    } catch (error) {
      showToast('Could not connect to payment gateway.', 'error');
      setShowFundModal(false);
    }
  };

  const submitTransfer = async (e) => {
    e.preventDefault();
    const amountInRupees = parseFloat(transferAmount);
    if (isNaN(amountInRupees) || amountInRupees <= 0) {
      return showToast('Invalid amount', 'error');
    }
    if (!transferReceiverId) {
      return showToast('Invalid receiver ID', 'error');
    }
    const amountInPaise = Math.round(amountInRupees * 100);

    if (amountInPaise > balance) {
      setTransferError('Insufficient balance');
      return;
    }

    setIsTransferring(true);
    try {
      await axios.post('/wallet/transfer', { 
        receiverUserId: transferReceiverId,
        amount: amountInPaise,
        note: transferNote || undefined
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      showToast(`Successfully sent ₹${amountInRupees}`);
      setShowTransferModal(false);
      setTransferAmount('');
      setTransferReceiverId('');
      setTimeout(() => window.location.reload(), 1000);
    } catch (error) {
      setShowTransferModal(false);
      if (error.response?.status === 403 && error.response?.data?.error === 'STEP_UP_REQUIRED') {
        setPendingTransfer({ receiverUserId: transferReceiverId, amount: amountInPaise, note: transferNote, displayAmount: amountInRupees });
        setShowOtpModal(true);
      } else {
        showToast(error.response?.data?.error || 'Transfer failed', 'error');
      }
    } finally {
      setIsTransferring(false);
    }
  };

  const confirmTransferWithPin = async (e) => {
    e.preventDefault();
    setIsTransferring(true);
    try {
      await axios.post('/wallet/transfer', { 
        ...pendingTransfer,
        otpCode: otpCode
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      showToast(`Successfully sent ₹${pendingTransfer.displayAmount}`);
      setShowOtpModal(false);
      setOtpCode('');
      setTimeout(() => window.location.reload(), 1000);
    } catch (error) {
      setPinError('Invalid PIN or transfer failed.');
      setOtpCode('');
    } finally {
      setIsTransferring(false);
    }
  };

  useEffect(() => {
    if (!token) return;
    const config = { headers: { Authorization: `Bearer ${token}` } };
    const fetchWallet = async (showLoading = false) => {
      if (showLoading) setLoading(true);
      try {
        const res = await axios.get('/wallet', config);
        setBalance(res.data.balance);
      } catch (error) {
        if (error.response?.status === 401) handleLogout();
      } finally {
        if (showLoading) setLoading(false);
      }
    };
    const fetchTransactions = async () => {
      try {
        const res = await axios.get('/transactions', config);
        setTransactions(res.data.transactions);
      } catch (error) {}
    };
    
    // Initial fetch
    fetchWallet(true);
    fetchTransactions();

    // Auto-refresh every 5 seconds
    const interval = setInterval(() => {
      fetchWallet(false);
      fetchTransactions();
    }, 5000);

    return () => clearInterval(interval);
  }, [token]);
  // Derive unique recent recipients from transaction history
  const recentRecipients = useMemo(() => {
    const recipients = [];
    const seen = new Set();
    transactions.forEach(tx => {
      if (tx.type === 'TRANSFER' && tx.direction === 'DEBIT' && tx.counterparty_user_id) {
        if (!seen.has(tx.counterparty_user_id)) {
          seen.add(tx.counterparty_user_id);
          recipients.push({
            id: tx.counterparty_user_id,
            name: tx.counterparty_name
          });
        }
      }
    });
    return recipients;
  }, [transactions]);

  if (!token) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4 font-sans text-slate-900 dark:text-white relative overflow-hidden transition-colors duration-300">
        {toast && (
          <div className={`fixed top-4 right-4 p-4 rounded-xl backdrop-blur-xl border flex items-center gap-3 z-50 animate-in fade-in slide-in-from-top-4 ${toast.type === 'error' ? 'bg-red-500/10 border-red-500/30 text-red-200' : 'bg-green-500/10 border-green-500/30 text-green-200'}`}>
            {toast.type === 'error' ? <AlertCircle size={20} /> : <CheckCircle size={20} />}
            <span className="font-medium text-sm">{toast.message}</span>
          </div>
        )}

        <div className="absolute top-4 right-4 z-20">
          <button
            onClick={() => setIsLightMode(!isLightMode)}
            className="flex items-center justify-center w-9 h-9 rounded-full bg-slate-200 dark:bg-white/10 hover:bg-slate-300 dark:hover:bg-white/20 border border-slate-300 dark:border-white/10 transition-all cursor-pointer text-slate-600 dark:text-slate-300"
          >
            {isLightMode ? <Moon size={16} /> : <Sun size={16} />}
          </button>
        </div>
        <div className="bg-white/80 dark:bg-white/5 backdrop-blur-2xl p-8 rounded-3xl border border-slate-200 dark:border-white/10 w-full max-w-md relative z-10 shadow-2xl shadow-black/10 dark:shadow-black/50">
          <div className="flex justify-center mb-8">
            <div className="bg-slate-100 dark:bg-white/10 p-4 rounded-2xl text-blue-500 dark:text-blue-400 border border-slate-200 dark:border-white/5 shadow-inner">
              <Lock size={28} />
            </div>
          </div>
          <h1 className="text-3xl font-bold text-center text-slate-900 dark:text-white mb-8 tracking-tight">Centinel</h1>

          {isRegistering ? (
            <form onSubmit={handleRegister} className="space-y-4">
              <div className="flex gap-3">
                <input
                  type="text"
                  placeholder="First name"
                  className="w-1/2 px-5 py-4 rounded-xl bg-slate-100 dark:bg-black/20 border border-slate-300 dark:border-white/10 focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/50 focus:outline-none text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 transition-all text-sm"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  required
                />
                <input
                  type="text"
                  placeholder="Last name"
                  className="w-1/2 px-5 py-4 rounded-xl bg-slate-100 dark:bg-black/20 border border-slate-300 dark:border-white/10 focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/50 focus:outline-none text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 transition-all text-sm"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  required
                />
              </div>
              <input
                type="email"
                placeholder="Email address"
                className="w-full px-5 py-4 rounded-xl bg-slate-100 dark:bg-black/20 border border-slate-300 dark:border-white/10 focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/50 focus:outline-none text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 transition-all text-sm"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
              <input
                type="password"
                placeholder="Password"
                className="w-full px-5 py-4 rounded-xl bg-slate-100 dark:bg-black/20 border border-slate-300 dark:border-white/10 focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/50 focus:outline-none text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 transition-all text-sm"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <input
                type="password"
                maxLength="4"
                placeholder="4-digit PIN"
                className="w-full px-5 py-4 rounded-xl bg-slate-100 dark:bg-black/20 border border-slate-300 dark:border-white/10 focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/50 focus:outline-none text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 transition-all text-sm"
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                required
              />
              <button
                type="submit"
                disabled={registering}
                className="w-full bg-blue-600 hover:bg-blue-500 text-white font-semibold py-4 rounded-xl transition-all shadow-[0_0_20px_rgba(37,99,235,0.3)] hover:shadow-[0_0_30px_rgba(37,99,235,0.5)] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {registering ? 'Creating Vault...' : 'Create Vault'}
              </button>
              <p className="text-center text-sm text-slate-500 dark:text-slate-400 mt-4">
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => { setIsRegistering(false); setPin(''); }}
                  className="text-blue-600 dark:text-blue-400 hover:text-blue-500 dark:hover:text-blue-300 font-semibold transition-colors cursor-pointer"
                >
                  Sign In
                </button>
              </p>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-5">
              <input
                type="email"
                placeholder="Email address"
                className="w-full px-5 py-4 rounded-xl bg-slate-100 dark:bg-black/20 border border-slate-300 dark:border-white/10 focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/50 focus:outline-none text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 transition-all text-sm"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
              <input
                type="password"
                placeholder="Password"
                className="w-full px-5 py-4 rounded-xl bg-slate-100 dark:bg-black/20 border border-slate-300 dark:border-white/10 focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/50 focus:outline-none text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 transition-all text-sm"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button 
                type="submit" 
                disabled={loggingIn}
                className="flex items-center justify-center gap-2 w-full bg-blue-600 hover:bg-blue-500 text-white font-semibold py-4 rounded-xl transition-all shadow-[0_0_20px_rgba(37,99,235,0.3)] hover:shadow-[0_0_30px_rgba(37,99,235,0.5)] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loggingIn ? <Loader2 size={20} className="animate-spin" /> : null}
                {loggingIn ? 'Accessing Vault...' : 'Access Vault'}
              </button>
              <p className="text-center text-sm text-slate-500 dark:text-slate-400 mt-4">
                Don't have an account?{' '}
                <button
                  type="button"
                  onClick={() => { setIsRegistering(true); setPin(''); }}
                  className="text-blue-600 dark:text-blue-400 hover:text-blue-500 dark:hover:text-blue-300 font-semibold transition-colors cursor-pointer"
                >
                  Register
                </button>
              </p>
            </form>
          )}
        </div>
      </div>
    );
  }

  // Helper: transaction icon color by type + direction
  const getTxStyle = (tx) => {
    if (tx.type === 'FUND') return { bg: 'bg-blue-500/20', border: 'border-blue-500/30', text: 'text-blue-400', icon: <Plus size={18} /> };
    if (tx.direction === 'CREDIT') return { bg: 'bg-green-500/20', border: 'border-green-500/30', text: 'text-green-400', icon: <ArrowRightLeft size={18} /> };
    return { bg: 'bg-red-500/20', border: 'border-red-500/30', text: 'text-red-400', icon: <ArrowRightLeft size={18} style={{ transform: 'scaleX(-1)' }} /> };
  };



  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0a1628] p-4 md:p-6 font-sans text-slate-600 dark:text-slate-200 relative overflow-hidden transition-colors duration-300">
      {/* Toast Notification */}
      {toast && (
        <div className={`fixed top-6 right-6 p-4 rounded-2xl backdrop-blur-xl border flex items-center gap-3 z-50 shadow-2xl shadow-black/50 ${toast.type === 'error' ? 'bg-red-500/10 border-red-500/30 text-red-200' : 'bg-green-500/10 border-green-500/30 text-green-200'}`}>
          {toast.type === 'error' ? <AlertCircle size={20} /> : <CheckCircle size={20} />}
          <span className="font-medium text-sm">{toast.message}</span>
          <button onClick={() => setToast(null)} className="ml-2 hover:opacity-70 cursor-pointer transition-opacity"><X size={16} /></button>
        </div>
      )}

      
      <div className="max-w-[1400px] w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 relative z-10">
        
        {/* Left Column: AI Advisor */}
        <div className="lg:col-span-3 flex flex-col gap-6 order-2 lg:order-1 h-full">
          {/* ── AI Advisor Card ── */}
        <div className="bg-white dark:bg-white/[0.06] backdrop-blur-2xl px-6 py-5 rounded-2xl border border-slate-200 dark:border-white/10 shadow-sm dark:shadow-xl relative overflow-hidden">
          <div className="absolute -top-16 -right-16 w-48 h-48 bg-blue-600/10 rounded-full blur-3xl pointer-events-none"></div>
          <div className="relative z-10">
            <div className="flex items-center gap-3 mb-2.5">
              <div className="w-10 h-10 rounded-xl bg-blue-500/20 border border-blue-400/25 flex items-center justify-center shrink-0">
                <Sparkles className="text-blue-400" size={20} />
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">AI Advisor</h3>
            </div>
            {!insights ? (
              <>
                <p className="text-[13px] text-slate-400 leading-relaxed mb-4">
                  Financial insights for your wallet. Our AI model analyzes your ledger to surface actionable advice and spending patterns.
                </p>
                <button
                  onClick={fetchInsights}
                  disabled={loadingAi}
                  className="w-full bg-blue-600 dark:bg-white text-white dark:text-slate-950 dark:text-slate-950 font-semibold text-sm py-3 rounded-xl hover:bg-slate-100 transition-all shadow-sm disabled:opacity-50 cursor-pointer"
                >
                  {loadingAi ? 'Analyzing Ledger...' : 'Generate Insights'}
                </button>
              </>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-blue-300 font-semibold uppercase tracking-wider">Health: {insights.healthScore}</span>
                  <button onClick={fetchInsights} disabled={loadingAi} className="text-xs text-slate-400 hover:text-white transition-colors cursor-pointer disabled:opacity-50">
                    {loadingAi ? 'Refreshing...' : 'Refresh'}
                  </button>
                </div>
                <p className="text-[13px] text-slate-300 leading-relaxed">{insights.summary}</p>
                <div className="pt-3 border-t border-white/5 text-xs text-slate-400">
                  <span className="text-blue-400 font-semibold uppercase tracking-wider">Tip: </span>{insights.advice}
                </div>
              </div>
            )}
          </div>
        </div>
        </div>

        {/* Center Column: Header, Balance, Transactions */}
        <div className="lg:col-span-6 flex flex-col gap-6 order-1 lg:order-2 h-full">
          {/* ── Header ── */}
        <div className="relative z-50 flex justify-between items-center bg-white dark:bg-white/[0.06] backdrop-blur-xl px-5 py-3.5 rounded-2xl border border-slate-200 dark:border-white/10 shadow-sm dark:shadow-lg">
          <h1 className="text-base font-bold flex items-center gap-2.5 text-slate-900 dark:text-white tracking-tight">
            <div className="w-7 h-7 rounded-lg bg-blue-500/20 border border-blue-400/30 flex items-center justify-center">
              <Wallet className="text-blue-400" size={15} />
            </div>
            Centinel
          </h1>
          <div className="relative flex items-center gap-3">
            <button
              onClick={() => setIsLightMode(!isLightMode)}
              className="flex items-center justify-center w-9 h-9 rounded-full bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/20 border border-slate-200 dark:border-white/10 transition-all cursor-pointer text-slate-600 dark:text-slate-300"
            >
              {isLightMode ? <Moon size={16} /> : <Sun size={16} />}
            </button>
            <div className="relative">
            <button
              onClick={() => setShowProfileMenu(!showProfileMenu)}
              className="flex items-center justify-center w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 border border-white/10 transition-all cursor-pointer text-slate-300"
            >
              <User size={16} />
            </button>
            {showProfileMenu && (
              <div className="absolute top-12 right-0 w-64 bg-slate-900/95 backdrop-blur-2xl border border-white/10 rounded-2xl shadow-2xl overflow-hidden z-50">
                <div className="p-4 border-b border-white/10">
                  <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">Account ID</p>
                  <div className="flex items-center justify-between bg-black/30 p-2 rounded-lg border border-white/5">
                    <span className="text-xs font-mono text-blue-300 truncate mr-2">{userId}</span>
                    <button onClick={handleCopyId} className="text-slate-400 hover:text-white transition-colors cursor-pointer"><Copy size={14} /></button>
                  </div>
                </div>
                <div className="p-2">
                  <button onClick={handleLogout} className="w-full text-left px-4 py-2 text-sm text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded-lg flex items-center gap-2 transition-all cursor-pointer">
                    <LogOut size={16} /> Sign Out
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
        </div>
          {/* ── Balance Card ── */}
        <div className="bg-white dark:bg-white/[0.06] backdrop-blur-2xl px-6 py-5 rounded-2xl border border-slate-200 dark:border-white/10 shadow-sm dark:shadow-xl flex justify-between items-center gap-4">
          <div>
            <p className="text-[11px] font-semibold text-slate-400 tracking-widest uppercase mb-1">Total Balance</p>
            {loading ? (
              <div className="h-10 w-44 bg-white/10 animate-pulse rounded-xl"></div>
            ) : (
              <h2 className="text-4xl font-bold text-slate-900 dark:text-white tracking-tight">
                {new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(balance / 100)}
              </h2>
            )}
          </div>
          <div className="flex flex-col gap-2 shrink-0">
            <button
              onClick={() => setShowFundModal(true)}
              className="cursor-pointer flex items-center justify-center gap-1.5 bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold px-5 py-2.5 rounded-xl transition-all shadow-[0_0_16px_rgba(37,99,235,0.35)] hover:shadow-[0_0_24px_rgba(37,99,235,0.5)]"
            >
              <Plus size={15} /> Fund
            </button>
            <button
              onClick={() => setShowTransferModal(true)}
              className="cursor-pointer flex items-center justify-center gap-1.5 bg-white/10 hover:bg-white/20 border border-white/10 text-white text-sm font-semibold px-5 py-2.5 rounded-xl transition-all"
            >
              <Send size={14} /> Transfer
            </button>
          </div>
        </div>
          {/* ── Recent Transactions ── */}
        <div id="tx-section">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-900 dark:text-white mb-3 px-1">Recent Transactions</h3>
          <div className="bg-white dark:bg-white/[0.06] backdrop-blur-2xl rounded-2xl border border-slate-200 dark:border-white/10 shadow-sm dark:shadow-xl overflow-hidden">
            {loading ? (
              <div className="space-y-px">
                {[1, 2, 3].map(i => (
                  <div key={i} className="h-16 w-full bg-white/5 animate-pulse"></div>
                ))}
              </div>
            ) : transactions.length === 0 ? (
              <div className="text-center py-14">
                <ArrowRightLeft size={40} className="mx-auto mb-3 text-slate-300 dark:text-slate-700" />
                <p className="text-sm font-medium text-slate-500">No transactions yet</p>
              </div>
            ) : (
              <>
                <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                  {(showAllTx ? transactions : transactions.slice(0, 5)).map((tx) => {
                    const style = getTxStyle(tx);
                    const isCredit = tx.direction === 'CREDIT';
                    return (
                      <div key={tx.transaction_id} className="flex justify-between items-center px-5 py-4 hover:bg-slate-50 dark:hover:bg-white/[0.04] transition-colors">
                        <div className="flex items-center gap-4">
                          <div className={`w-10 h-10 rounded-full ${style.bg} border ${style.border} ${style.text} flex items-center justify-center shrink-0`}>
                            {style.icon}
                          </div>
                          <div>
                            <p className="text-sm font-semibold text-slate-900 dark:text-white capitalize">{tx.type.toLowerCase()}</p>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              {new Date(tx.created_at).toLocaleDateString('en-IN', { month: '2-digit', day: '2-digit', year: 'numeric' })} • {tx.status.charAt(0) + tx.status.slice(1).toLowerCase()}
                            </p>
                          </div>
                        </div>
                        <span className={`text-sm font-bold ${isCredit ? 'text-green-400' : 'text-slate-300'}`}>
                          {isCredit ? '+' : '-'}{new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(tx.amount / 100)}
                        </span>
                      </div>
                    );
                  })}
                </div>
                {transactions.length > 5 && (
                  <button
                    onClick={() => setShowAllTx(!showAllTx)}
                    className="w-full py-3 text-sm text-slate-400 hover:text-blue-500 dark:text-white transition-colors cursor-pointer border-t border-white/[0.06]"
                  >
                    {showAllTx ? 'Show Less' : `View All (${transactions.length - 5} more)`}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
        </div>

        {/* Right Column: Natural Language */}
        <div className="lg:col-span-3 flex flex-col gap-6 order-3 lg:order-3 h-full">
          {/* ── Natural Language Command Bar ── */}
        <div className="bg-white dark:bg-white/[0.06] backdrop-blur-2xl px-6 py-5 rounded-2xl border border-slate-200 dark:border-white/10 shadow-sm dark:shadow-xl relative overflow-hidden">
          <div className="absolute -top-20 -left-10 w-56 h-56 bg-violet-600/8 rounded-full blur-3xl pointer-events-none" />
          <div className="relative z-10">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 rounded-xl bg-violet-500/20 border border-violet-400/25 flex items-center justify-center shrink-0">
                <MessageSquare className="text-violet-400" size={18} />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white leading-tight">Natural Language</h3>
                <p className="text-[11px] text-slate-500">Type a command in plain English</p>
              </div>
            </div>

            <form onSubmit={handleNlCommand} className="flex gap-2">
              <div className="relative flex-1">
                <input
                  id="nl-command-bar"
                  type="text"
                  value={nlCommand}
                  onChange={(e) => { setNlCommand(e.target.value); setNlStatus(null); setNlMessage(''); }}
                  placeholder={nlInputHint || 'e.g. "Send ₹50 to Sarah for dinner"'}
                  className={`w-full px-4 py-3 rounded-xl bg-slate-100 dark:bg-black/30 border transition-all text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none ${
                    nlStatus === 'NEED_INFO'
                      ? 'border-amber-500/60 focus:border-amber-400 focus:ring-1 focus:ring-amber-400/40'
                      : nlStatus === 'UNKNOWN'
                      ? 'border-red-500/40 focus:border-red-400 focus:ring-1 focus:ring-red-400/30'
                      : 'border-white/10 focus:border-violet-500/50 focus:ring-1 focus:ring-violet-500/30'
                  }`}
                  disabled={nlLoading}
                />
              </div>
              <button
                type="submit"
                disabled={nlLoading || !nlCommand.trim()}
                className="px-4 py-3 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold transition-all shadow-[0_0_16px_rgba(124,58,237,0.3)] hover:shadow-[0_0_24px_rgba(124,58,237,0.5)] disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2 cursor-pointer"
              >
                {nlLoading ? <Loader2 size={15} className="animate-spin" /> : <Send size={14} />}
                {nlLoading ? 'Parsing' : 'Run'}
              </button>
            </form>

            {/* Status feedback */}
            {nlStatus === 'NEED_INFO' && nlMessage && (
              <div className="mt-3 flex items-start gap-2 text-amber-400 bg-amber-500/10 border border-amber-500/20 rounded-xl px-4 py-3">
                <AlertCircle size={15} className="mt-0.5 shrink-0" />
                <p className="text-xs leading-relaxed">{nlMessage}</p>
              </div>
            )}
            {(nlStatus === 'UNKNOWN' || nlStatus === 'RECIPIENT_NOT_FOUND') && nlMessage && (
              <div className="mt-3 flex items-start gap-2 text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3">
                <AlertCircle size={15} className="mt-0.5 shrink-0" />
                <p className="text-xs leading-relaxed">{nlMessage}</p>
              </div>
            )}
            {nlStatus === 'VIEW_HISTORY' && nlMessage && (
              <div className="mt-3 flex items-center gap-2 text-blue-400 bg-blue-500/10 border border-blue-500/20 rounded-xl px-4 py-3">
                <History size={14} className="shrink-0" />
                <p className="text-xs">{nlMessage}</p>
              </div>
            )}

            {/* Ambiguous recipient picker */}
            {nlStatus === 'AMBIGUOUS_RECIPIENT' && nlAmbiguous && (
              <div className="mt-3 bg-black/30 border border-white/10 rounded-xl overflow-hidden">
                <p className="text-xs text-slate-400 px-4 py-2.5 border-b border-white/5">Multiple matches found — who did you mean?</p>
                {nlAmbiguous.matches.map((match) => (
                  <button
                    key={match.id}
                    onClick={() => handleAmbiguousPick(match)}
                    className="w-full flex items-center justify-between px-4 py-3 hover:bg-white/5 transition-colors text-left cursor-pointer border-b border-white/[0.04] last:border-0"
                  >
                    <div>
                      <p className="text-sm font-semibold text-white">{match.name}</p>
                      <p className="text-[11px] text-slate-500 font-mono">{match.id}</p>
                    </div>
                    <ChevronDown size={14} className="text-slate-500 -rotate-90" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        
        {/* ── Recent Recipients ── */}
        <div className="bg-white dark:bg-white/[0.06] backdrop-blur-2xl px-6 py-5 rounded-2xl border border-slate-200 dark:border-white/10 shadow-sm dark:shadow-xl relative overflow-hidden">
          <h3 className="text-base font-bold text-slate-900 dark:text-white mb-3">Recent Recipients</h3>
          {recentRecipients.length === 0 ? (
            <p className="text-sm text-slate-500 py-4 text-center">No recent recipients</p>
          ) : (
            <div className="flex flex-col gap-2">
              {(showAllRecipients ? recentRecipients : recentRecipients.slice(0, 3)).map((recipient, idx) => (
                <div key={idx} className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-black/30 border border-slate-100 dark:border-white/5">
                  <div className="flex items-center gap-3 overflow-hidden">
                    <div className="w-8 h-8 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-500 flex items-center justify-center shrink-0">
                      <User size={14} />
                    </div>
                    <div className="flex flex-col min-w-0">
                      <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {recipient.name}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500 truncate" title={recipient.id}>
                        {recipient.id}
                      </span>
                    </div>
                  </div>
                  <button 
                    onClick={() => {
                      navigator.clipboard.writeText(recipient.id);
                      showToast('Copied UUID to clipboard!');
                    }} 
                    className="text-slate-400 hover:text-blue-600 dark:hover:text-blue-500 transition-colors ml-2 cursor-pointer shrink-0 bg-white/50 dark:bg-white/5 hover:bg-white dark:hover:bg-white/10 p-1.5 rounded-md"
                    title="Copy UUID"
                  >
                    <Copy size={14} />
                  </button>
                </div>
              ))}
              {recentRecipients.length > 3 && (
                <button
                  onClick={() => setShowAllRecipients(!showAllRecipients)}
                  className="w-full py-2.5 mt-1 text-sm text-slate-400 hover:text-blue-500 dark:text-white transition-colors cursor-pointer border-t border-slate-100 dark:border-white/[0.06]"
                >
                  {showAllRecipients ? 'Show Less' : `View All (${recentRecipients.length - 3} more)`}
                </button>
              )}
            </div>
          )}
        </div>
        </div>

      </div>


      {/* --- FUND MODAL --- */}
      {showFundModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4 z-50 animate-in fade-in">
          <div className="bg-slate-900 border border-white/10 p-8 rounded-3xl shadow-2xl max-w-sm w-full animate-in zoom-in-95">
            <div className="flex justify-center mb-6">
              <div className="bg-blue-500/20 p-4 rounded-2xl text-blue-400 border border-blue-500/30">
                <Plus size={32} />
              </div>
            </div>
            <h2 className="text-2xl font-bold text-center text-white mb-8 tracking-tight">Add Funds</h2>
            <form onSubmit={submitFund}>
              <div className="relative mb-8">
                <span className="absolute left-6 top-1/2 -translate-y-1/2 text-slate-500 text-xl font-medium">₹</span>
                <input 
                  type="number"
                  step="0.01"
                  placeholder="0.00"
                  className="w-full pl-12 pr-6 py-4 rounded-2xl bg-black/40 border border-white/10 focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/50 focus:outline-none text-white text-xl transition-all"
                  value={fundAmount}
                  onChange={(e) => setFundAmount(e.target.value)}
                  autoFocus
                  required
                />
              </div>
              <div className="flex gap-4">
                <button 
                  type="button" 
                  onClick={() => { setShowFundModal(false); setFundAmount(''); }}
                  className="cursor-pointer flex-1 bg-white/5 text-slate-300 font-semibold py-4 rounded-xl hover:bg-white/10 border border-white/5 transition-all"
                >
                  Cancel
                </button>
                <button 
                  type="submit"
                  className="cursor-pointer flex-1 bg-blue-600 text-white font-semibold py-4 rounded-xl hover:bg-blue-500 shadow-[0_0_20px_rgba(37,99,235,0.2)] transition-all"
                >
                  Proceed
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- TRANSFER MODAL --- */}
      {showTransferModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4 z-50 animate-in fade-in">
          <div className="bg-slate-900 border border-white/10 p-8 rounded-3xl shadow-2xl max-w-md w-full animate-in zoom-in-95">
            <div className="flex justify-center mb-6">
              <div className="bg-white/10 p-4 rounded-2xl text-white border border-white/10">
                <Send size={32} />
              </div>
            </div>
            <h2 className="text-2xl font-bold text-center text-white mb-8 tracking-tight">Send Money</h2>
            <form onSubmit={submitTransfer} className="space-y-6">
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-2 uppercase tracking-wider">Receiver Account ID</label>
                  <input 
                    type="text"
                    placeholder="Paste Account ID here"
                    className="w-full px-5 py-4 rounded-2xl bg-black/40 border border-white/10 focus:border-white/30 focus:ring-1 focus:ring-white/30 focus:outline-none text-white transition-all text-sm font-mono"
                    value={transferReceiverId}
                    onChange={(e) => { setTransferReceiverId(e.target.value); setTransferError(''); }}
                    required
                    autoFocus
                  />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-2 uppercase tracking-wider">Amount</label>
                <div className="relative">
                  <span className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-500 font-medium text-lg">₹</span>
                  <input 
                    type="number"
                    step="0.01"
                    placeholder="0.00"
                    className="w-full pl-10 pr-5 py-4 rounded-2xl bg-black/40 border border-white/10 focus:border-white/30 focus:ring-1 focus:ring-white/30 focus:outline-none text-white transition-all text-lg"
                    value={transferAmount}
                    onChange={(e) => { setTransferAmount(e.target.value); setTransferError(''); }}
                    required
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-2 uppercase tracking-wider">Note (optional)</label>
                <textarea
                  placeholder="What's this for?"
                  rows="2"
                  className="w-full px-5 py-3 rounded-2xl bg-black/40 border border-white/10 focus:border-white/30 focus:ring-1 focus:ring-white/30 focus:outline-none text-white transition-all text-sm resize-none"
                  value={transferNote}
                  onChange={(e) => setTransferNote(e.target.value)}
                />
              </div>
              {transferError && (
                <p className="text-red-400 text-sm text-center">{transferError}</p>
              )}
              <div className="flex gap-4 pt-4">
                <button 
                  type="button" 
                  onClick={() => { setShowTransferModal(false); setTransferAmount(''); setTransferReceiverId(''); setTransferNote(''); setTransferError(''); }}
                  className="cursor-pointer flex-1 bg-white/5 text-slate-300 font-semibold py-4 rounded-xl hover:bg-white/10 border border-white/5 transition-all"
                >
                  Cancel
                </button>
                <button 
                  type="submit"
                  disabled={isTransferring}
                  className="cursor-pointer flex-1 bg-white text-slate-950 font-bold py-4 rounded-xl hover:bg-slate-200 transition-all shadow-[0_0_20px_rgba(255,255,255,0.1)] disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isTransferring ? 'Sending...' : 'Send Funds'}
                </button>
              </div>
              {isTransferring && (
                <div className="flex items-center justify-center gap-2 mt-4">
                  <div className="w-4 h-4 border-2 border-blue-400 border-t-transparent rounded-full animate-spin"></div>
                  <p className="text-blue-400 text-sm animate-pulse">{TRANSFER_MESSAGES[transferStatusIndex]}</p>
                </div>
              )}
            </form>
          </div>
        </div>
      )}
      
      {/* --- SECURITY MODAL (STEP-UP VERIFICATION) --- */}
      {showOtpModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4 z-50 animate-in fade-in">
          <div className="bg-slate-900 border border-red-500/30 p-8 rounded-3xl shadow-2xl max-w-sm w-full animate-in zoom-in-95 relative overflow-hidden">
            <div className="absolute top-0 left-0 w-full h-1 bg-red-500"></div>
            <div className="flex justify-center mb-6">
              <div className="bg-red-500/20 p-4 rounded-2xl text-red-400 border border-red-500/30">
                <Lock size={32} />
              </div>
            </div>
            <h2 className="text-2xl font-bold text-center text-white mb-3 tracking-tight">Security Check</h2>
            <p className="text-center text-slate-400 mb-8 text-sm leading-relaxed">
              This transfer of <span className="font-bold text-white">₹{pendingTransfer?.displayAmount}</span> triggered our fraud detection system. Enter your 4-digit PIN to confirm.
            </p>
            
            <form onSubmit={confirmTransferWithPin}>
              <input 
                type="password"
                maxLength="4"
                placeholder="••••"
                className="w-full text-center text-3xl tracking-[0.5em] px-4 py-5 rounded-2xl bg-black/40 border border-white/10 focus:border-red-500/50 focus:ring-1 focus:ring-red-500/50 focus:outline-none text-white font-mono transition-all"
                value={otpCode}
                onChange={(e) => { setOtpCode(e.target.value); setPinError(''); }}
                autoFocus
                required
              />
              {pinError && (
                <p className="text-red-400 text-sm text-center mt-3">{pinError}</p>
              )}
              <div className="flex gap-4 mt-6">
                <button 
                  type="button" 
                  onClick={() => { setShowOtpModal(false); setOtpCode(''); setPinError(''); }}
                  className="cursor-pointer flex-1 bg-white/5 text-slate-300 font-semibold py-4 rounded-xl hover:bg-white/10 border border-white/5 transition-all"
                >
                  Cancel
                </button>
                <button 
                  type="submit"
                  disabled={isTransferring}
                  className="cursor-pointer flex-1 bg-red-600 text-white font-semibold py-4 rounded-xl hover:bg-red-500 shadow-[0_0_20px_rgba(220,38,38,0.2)] transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isTransferring ? 'Verifying...' : 'Verify'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- NL CONFIRMATION MODAL --- */}
      {showNlConfirm && nlAction && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4 z-50 animate-in fade-in">
          <div className="bg-slate-900 border border-violet-500/30 p-8 rounded-3xl shadow-2xl max-w-sm w-full animate-in zoom-in-95 relative overflow-hidden">
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-violet-500 to-purple-500" />
            <div className="flex justify-center mb-6">
              <div className="bg-violet-500/20 p-4 rounded-2xl text-violet-400 border border-violet-500/30">
                <Send size={28} />
              </div>
            </div>
            <h2 className="text-xl font-bold text-center text-white mb-2 tracking-tight">Confirm Transfer?</h2>
            <p className="text-center text-slate-400 text-sm mb-6 leading-relaxed">
              You are about to send{' '}
              <span className="font-bold text-white">
                {new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(nlAction.amount)}
              </span>{' '}
              to{' '}
              <span className="font-bold text-white">{nlAction.recipient_name}</span>
              {nlAction.notes && (
                <> for <span className="italic text-slate-300">"{nlAction.notes}"</span></>
              )}
              .
            </p>
            <div className="bg-black/30 rounded-2xl border border-white/5 p-4 mb-6 space-y-2">
              <div className="flex justify-between text-xs">
                <span className="text-slate-500 uppercase tracking-wider">Recipient</span>
                <span className="text-white font-semibold">{nlAction.recipient_name}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-slate-500 uppercase tracking-wider">Account ID</span>
                <span className="text-white font-mono truncate max-w-[150px] text-right" title={nlAction.recipient_id}>
                  {nlAction.recipient_id}
                </span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-slate-500 uppercase tracking-wider">Amount</span>
                <span className="text-violet-300 font-bold">
                  {new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(nlAction.amount)}
                </span>
              </div>
              {nlAction.notes && (
                <div className="flex justify-between text-xs">
                  <span className="text-slate-500 uppercase tracking-wider">Note</span>
                  <span className="text-slate-300 italic">{nlAction.notes}</span>
                </div>
              )}
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => { setShowNlConfirm(false); resetNl(); }}
                disabled={nlConfirming}
                className="cursor-pointer flex-1 bg-white/5 text-slate-300 font-semibold py-3.5 rounded-xl hover:bg-white/10 border border-white/5 transition-all disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmNlTransfer}
                disabled={nlConfirming}
                className="cursor-pointer flex-1 bg-violet-600 text-white font-bold py-3.5 rounded-xl hover:bg-violet-500 shadow-[0_0_20px_rgba(124,58,237,0.3)] transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {nlConfirming ? <><Loader2 size={15} className="animate-spin" /> Sending...</> : 'Confirm & Send'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
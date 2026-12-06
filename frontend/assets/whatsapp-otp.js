/**
 * Reusable WhatsApp OTP verification for LavKare signup (patient + doctor).
 * Expects DOM ids: phone, waOtpBlock, waSendBtn, waOtpInput, waVerifyBtn,
 * waOtpStatus, waOtpErr, waVerifiedBadge, waChangeBtn
 */
(function (root) {
  const COOLDOWN = 45;

  function normalizePhone(raw) {
    let d = String(raw || '').replace(/\D/g, '');
    if (d.startsWith('91') && d.length === 12) d = d.slice(2);
    if (d.startsWith('0') && d.length === 11) d = d.slice(1);
    if (!/^[6-9]\d{9}$/.test(d)) return null;
    return '+91' + d;
  }

  function createWhatsAppOtpController(opts) {
    const phoneEl = opts.phoneEl;
    const sendBtn = opts.sendBtn;
    const otpInput = opts.otpInput;
    const verifyBtn = opts.verifyBtn;
    const statusEl = opts.statusEl;
    const errEl = opts.errEl;
    const badgeEl = opts.badgeEl;
    const changeBtn = opts.changeBtn;
    const blockEl = opts.blockEl;
    const onChange = typeof opts.onChange === 'function' ? opts.onChange : function () {};

    let enabled = false;
    let phoneVerificationToken = '';
    let verifiedPhone = '';
    let cooldownTimer = null;
    let cooldownLeft = 0;
    let otpSent = false;

    function setErr(msg) {
      if (errEl) errEl.textContent = msg || '';
    }
    function setStatus(msg) {
      if (statusEl) statusEl.textContent = msg || '';
    }
    function isVerified() {
      return !!(enabled && phoneVerificationToken && verifiedPhone);
    }
    function getToken() {
      return phoneVerificationToken || '';
    }
    function clearVerification(reason) {
      phoneVerificationToken = '';
      verifiedPhone = '';
      if (badgeEl) badgeEl.style.display = 'none';
      if (changeBtn) changeBtn.style.display = 'none';
      if (otpInput) {
        otpInput.value = '';
        otpInput.disabled = !otpSent;
      }
      if (reason) setErr(reason);
      onChange();
    }
    function markVerified(phone, token) {
      phoneVerificationToken = token;
      verifiedPhone = phone;
      if (badgeEl) badgeEl.style.display = 'inline-flex';
      if (changeBtn) changeBtn.style.display = 'inline';
      if (otpInput) otpInput.disabled = true;
      if (sendBtn) sendBtn.disabled = true;
      if (verifyBtn) verifyBtn.disabled = true;
      setErr('');
      setStatus('WhatsApp verified');
      onChange();
    }
    function tickCooldown() {
      if (cooldownLeft <= 0) {
        clearInterval(cooldownTimer);
        cooldownTimer = null;
        if (sendBtn && !isVerified()) {
          sendBtn.disabled = false;
          sendBtn.textContent = otpSent ? 'Resend WhatsApp OTP' : 'Send WhatsApp OTP';
        }
        return;
      }
      if (sendBtn) {
        sendBtn.disabled = true;
        sendBtn.textContent = 'Resend in ' + cooldownLeft + 's';
      }
      cooldownLeft -= 1;
    }
    function startCooldown(seconds) {
      cooldownLeft = seconds || COOLDOWN;
      clearInterval(cooldownTimer);
      tickCooldown();
      cooldownTimer = setInterval(tickCooldown, 1000);
    }

    function setEnabled(on) {
      enabled = !!on;
      if (blockEl) blockEl.style.display = enabled ? 'block' : 'none';
      if (!enabled) {
        clearVerification('');
        setStatus('');
      }
      onChange();
    }

    async function sendOtp() {
      setErr('');
      const phone = normalizePhone(phoneEl && phoneEl.value);
      if (!phone) {
        setErr('Enter a valid Indian mobile number (10 digits, starting with 6–9)');
        return;
      }
      if (!root.LavKareAPI) {
        setErr('API client unavailable');
        return;
      }
      sendBtn.disabled = true;
      try {
        const res = await LavKareAPI.sendWhatsAppOtp(phone);
        otpSent = true;
        if (otpInput) {
          otpInput.disabled = false;
          otpInput.focus();
        }
        if (verifyBtn) verifyBtn.disabled = false;
        setStatus('OTP sent on WhatsApp');
        startCooldown(res.cooldownSeconds || COOLDOWN);
      } catch (e) {
        setErr(e.message || 'Failed to send OTP');
        if (e.status === 429 && e.data && e.data.cooldownSeconds) {
          startCooldown(e.data.cooldownSeconds);
        } else if (sendBtn) {
          sendBtn.disabled = false;
          sendBtn.textContent = 'Send WhatsApp OTP';
        }
      }
      onChange();
    }

    async function verifyOtp() {
      setErr('');
      const phone = normalizePhone(phoneEl && phoneEl.value);
      const otp = String(otpInput && otpInput.value || '').trim();
      if (!phone) {
        setErr('Enter a valid mobile number');
        return;
      }
      if (!/^\d{6}$/.test(otp)) {
        setErr('Enter the 6-digit OTP from WhatsApp');
        return;
      }
      verifyBtn.disabled = true;
      try {
        const res = await LavKareAPI.verifyWhatsAppOtp(phone, otp);
        markVerified(res.phone || phone, res.phoneVerificationToken || '');
      } catch (e) {
        setErr(e.message || 'Verification failed');
        verifyBtn.disabled = false;
      }
      onChange();
    }

    if (sendBtn) sendBtn.addEventListener('click', sendOtp);
    if (verifyBtn) verifyBtn.addEventListener('click', verifyOtp);
    if (changeBtn) {
      changeBtn.addEventListener('click', () => {
        clearVerification('');
        otpSent = false;
        if (sendBtn) {
          sendBtn.disabled = false;
          sendBtn.textContent = 'Send WhatsApp OTP';
        }
        if (verifyBtn) verifyBtn.disabled = false;
        if (otpInput) otpInput.disabled = false;
        if (phoneEl) phoneEl.focus();
        setStatus('');
      });
    }
    if (phoneEl) {
      phoneEl.addEventListener('input', () => {
        if (!isVerified()) return;
        const now = normalizePhone(phoneEl.value);
        if (now !== verifiedPhone) {
          clearVerification('Mobile number changed — verify WhatsApp OTP again');
          otpSent = false;
          if (sendBtn) {
            sendBtn.disabled = false;
            sendBtn.textContent = 'Send WhatsApp OTP';
          }
          if (verifyBtn) verifyBtn.disabled = false;
        }
      });
    }

    return {
      setEnabled,
      isEnabled: () => enabled,
      isVerified,
      getToken,
      getVerifiedPhone: () => verifiedPhone,
      clearVerification,
      requireOk: () => !enabled || isVerified(),
    };
  }

  root.LavKareWhatsAppOtp = { createWhatsAppOtpController, normalizePhone };
})(typeof window !== 'undefined' ? window : globalThis);

/**
 * LavKare in-app consultation room — Jitsi Meet External API + PiP minimize.
 * Used by /join/:token and the doctor Consultation Workspace.
 */
(function (root) {
  const JITSI_DOMAIN = 'meet.jit.si';
  let api = null;
  let scriptPromise = null;

  function loadScript() {
    if (root.JitsiMeetExternalAPI) return Promise.resolve();
    if (scriptPromise) return scriptPromise;
    scriptPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://meet.jit.si/external_api.js';
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('Could not load video room'));
      document.head.appendChild(s);
    });
    return scriptPromise;
  }

  function destroy() {
    try { if (api) api.dispose(); } catch (_) {}
    api = null;
  }

  /**
   * @param {HTMLElement} parent
   * @param {{ roomName: string, displayName?: string, subject?: string }} opts
   */
  async function mount(parent, opts) {
    if (!parent || !opts?.roomName) throw new Error('Missing room container or name');
    destroy();
    parent.innerHTML = '';
    await loadScript();
    const width = parent.clientWidth || parent.offsetWidth || 480;
    const height = Math.max(220, parent.clientHeight || Math.round(width * 0.7));
    api = new root.JitsiMeetExternalAPI(JITSI_DOMAIN, {
      roomName: opts.roomName,
      parentNode: parent,
      width: '100%',
      height,
      userInfo: { displayName: opts.displayName || 'LavKare user' },
      configOverwrite: {
        prejoinPageEnabled: false,
        startWithAudioMuted: false,
        startWithVideoMuted: false,
        disableDeepLinking: true,
        subject: opts.subject || 'LavKare consultation',
      },
      interfaceConfigOverwrite: {
        TOOLBAR_BUTTONS: [
          'microphone', 'camera', 'desktop', 'fullscreen',
          'fodeviceselection', 'hangup', 'chat', 'settings', 'raisehand',
          'videoquality', 'tileview',
        ],
        SHOW_JITSI_WATERMARK: false,
        SHOW_WATERMARK_FOR_GUESTS: false,
        DEFAULT_BACKGROUND: '#0B6E79',
      },
    });
    return api;
  }

  function toggleAudio() {
    if (api) api.executeCommand('toggleAudio');
  }
  function toggleVideo() {
    if (api) api.executeCommand('toggleVideo');
  }

  root.LavKareConsultRoom = {
    mount,
    destroy,
    toggleAudio,
    toggleVideo,
    getApi: () => api,
  };
})(typeof window !== 'undefined' ? window : globalThis);

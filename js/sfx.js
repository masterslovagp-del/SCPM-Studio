/*
 * SCPM Studio — SFX + Background Music Playlist (JSON loading)
 */
(function (global) {
    var ctx = null;
    var unlocked = false;
    var muted = false;

    var FLIP_SRC = 'assets/sfx/cassette-flip.wav';
    var REEL_SRC = 'assets/sfx/reel-loop.wav';

    var MUSIC_PLAYLIST = [];
    var flipAudio = null, flipVolume = 0.9;
    var reelAudio = null, reelOn = false, REEL_VOL = 0.22;
    var musicAudio = null, musicOn = false, musicIndex = 0, MUSIC_VOL = 0.35;
    // Handoff state keeps the current track/time when Side A and Side B
    // navigate to each other as separate HTML documents.
    var MUSIC_HANDOFF_KEY = 'scpm_music_handoff';
    var musicResumeTime = 0;
    var musicShouldResume = false;
    var musicHasHandoff = false;
    var lastMusicStateSave = 0;

    try {
        var handoff = JSON.parse(sessionStorage.getItem(MUSIC_HANDOFF_KEY) || 'null');
        if (handoff && typeof handoff === 'object') {
            var handoffIndex = parseInt(handoff.index, 10);
            if (Number.isInteger(handoffIndex) && handoffIndex >= 0) musicIndex = handoffIndex;
            var handoffTime = Number(handoff.time);
            musicResumeTime = Number.isFinite(handoffTime) && handoffTime > 0 ? handoffTime : 0;
            musicShouldResume = handoff.playing === true;
            musicHasHandoff = true;
        }
    } catch (e) {}

    try {
        var savedVol = localStorage.getItem('scpm_music_volume');
        if (savedVol !== null) MUSIC_VOL = parseFloat(savedVol) || 0.35;
        muted = localStorage.getItem('scpm_sfx_muted') === '1';
    } catch (e) {}

    fetch('assets/sfx/music/playlist.json')
        .then(function(r) { return r.json(); })
        .then(function(list) {
            if (Array.isArray(list)) {
                MUSIC_PLAYLIST = list.map(function(name) { return 'assets/sfx/music/' + name; });
                console.log('[Sfx] Плейлист загружен:', MUSIC_PLAYLIST);
                try {
                    if (!musicHasHandoff) {
                        var savedIdx = parseInt(localStorage.getItem('scpm_music_idx') || '0', 10);
                        musicIndex = (Number.isInteger(savedIdx) && savedIdx >= 0 && savedIdx < MUSIC_PLAYLIST.length) ? savedIdx : 0;
                    } else if (musicIndex >= MUSIC_PLAYLIST.length) {
                        musicIndex = 0;
                    }
                } catch (e) {}
                updateMusicUI();
                // Try to resume as soon as the playlist is available. If the
                // browser blocks autoplay, the first user gesture retries it.
                if (musicShouldResume && !muted) {
                    setTimeout(resumeMusicFromHandoff, 0);
                }
            }
        })
        .catch(function(e) { console.warn('[Sfx] Не удалось загрузить playlist.json.', e); });

    function getCtx() {
        if (!ctx) {
            var AC = global.AudioContext || global.webkitAudioContext;
            if (!AC) return null;
            ctx = new AC();
        }
        return ctx;
    }

    function isMusicControl(target) {
        return !!(target && target.closest && target.closest(
            '#btnMusicToggle, #btnMusicPlay, #btnMusicMute, #btnMusicPrev, #btnMusicNext'
        ));
    }

    function unlock(skipAutoStart) {
        var c = getCtx();
        if (c && c.state === 'suspended') c.resume().catch(function () {});
        unlocked = true;
        if (!flipAudio) {
            try {
                flipAudio = new Audio(FLIP_SRC);
                flipAudio.preload = 'auto';
                flipAudio.volume = flipVolume;
            } catch (e) {}
        }
        if (!skipAutoStart && !muted) tryAutoStartMusic();
    }

    ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) {
        global.addEventListener(ev, function (event) {
            // Let the actual music button decide play/pause. A global
            // auto-start on pointerdown would otherwise immediately undo
            // the user's toggle action.
            unlock(isMusicControl(event && event.target));
        }, { once: true, passive: true });
    });

    function flipCassetteSynth() {
        var c = getCtx();
        if (!c) return;
        var t0 = c.currentTime, src = c.createBufferSource();
        var buf = c.createBuffer(1, Math.floor(c.sampleRate * 0.35), c.sampleRate);
        var data = buf.getChannelData(0);
        for (var i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        src.buffer = buf;
        var filt = c.createBiquadFilter();
        filt.type = 'bandpass';
        filt.frequency.setValueAtTime(400, t0);
        filt.frequency.exponentialRampToValueAtTime(2200, t0 + 0.12);
        filt.frequency.exponentialRampToValueAtTime(600, t0 + 0.28);
        var g = c.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.14, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.35);
        src.connect(filt); filt.connect(g); g.connect(c.destination);
        src.start(t0); src.stop(t0 + 0.36);
    }

    function flipCassette() {
        if (muted) return;
        unlock();
        try {
            if (!flipAudio) {
                flipAudio = new Audio(FLIP_SRC);
                flipAudio.preload = 'auto';
                flipAudio.volume = flipVolume;
            }
            var a = flipAudio.cloneNode(true);
            a.volume = flipVolume;
            var p = a.play();
            if (p && typeof p.then === 'function') p.catch(function () { flipCassetteSynth(); });
        } catch (e) { flipCassetteSynth(); }
    }

    function buyPulse(kind) {
        if (muted) return; unlock();
        var c = getCtx(); if (!c) return;
        var t0 = c.currentTime, f1 = kind === 'ETH' ? 520 : 380, f2 = kind === 'ETH' ? 780 : 560;
        [f1, f2].forEach(function (freq, i) {
            var osc = c.createOscillator(); osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, t0 + i * 0.07);
            var g = c.createGain();
            g.gain.setValueAtTime(0.0001, t0 + i * 0.07);
            g.gain.exponentialRampToValueAtTime(0.1 - i * 0.02, t0 + i * 0.07 + 0.01);
            g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.07 + 0.2);
            osc.connect(g); g.connect(c.destination);
            osc.start(t0 + i * 0.07); osc.stop(t0 + i * 0.07 + 0.25);
        });
    }

    function buySuccess(kind) {
        if (muted) return; unlock();
        var c = getCtx(); if (!c) return;
        var t0 = c.currentTime, base = kind === 'ETH' ? 440 : 330;
        [0, 1, 2].forEach(function (i) {
            var osc = c.createOscillator(); osc.type = 'sine';
            osc.frequency.value = base * (1 + i * 0.5);
            var g = c.createGain();
            g.gain.setValueAtTime(0.0001, t0 + i * 0.06);
            g.gain.exponentialRampToValueAtTime(0.07 - i * 0.015, t0 + i * 0.06 + 0.01);
            g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.06 + 0.25);
            osc.connect(g); g.connect(c.destination);
            osc.start(t0 + i * 0.06); osc.stop(t0 + i * 0.06 + 0.3);
        });
    }

    function setReel(on) {
        if (muted) on = false; on = !!on; unlock();
        if (!reelAudio) {
            try {
                reelAudio = new Audio(REEL_SRC);
                reelAudio.loop = true; reelAudio.preload = 'auto'; reelAudio.volume = REEL_VOL;
                try { reelAudio.load(); } catch (e) {}
            } catch (e) { return; }
        }
        if (on) {
            if (!reelAudio.paused && reelOn) return;
            var p = reelAudio.play();
            if (p && typeof p.then === 'function') p.then(function () { reelOn = true; }).catch(function () { reelOn = false; });
            else reelOn = true;
        } else {
            try { reelAudio.pause(); } catch (e) {}
            reelOn = false;
        }
    }

    function isReelOn() { return reelOn; }

    function saveMusicHandoff(force) {
        var now = Date.now();
        if (!force && now - lastMusicStateSave < 900) return;
        lastMusicStateSave = now;
        try {
            var currentTime = musicAudio && Number.isFinite(musicAudio.currentTime)
                ? musicAudio.currentTime
                : musicResumeTime;
            var playing = !!(musicOn || musicShouldResume || (musicAudio && !musicAudio.paused));
            sessionStorage.setItem(MUSIC_HANDOFF_KEY, JSON.stringify({
                index: musicIndex,
                time: Math.max(0, Number(currentTime) || 0),
                playing: playing
            }));
            localStorage.setItem('scpm_music_idx', String(musicIndex));
        } catch (e) {}
    }

    function startMusicAudio(audio) {
        if (!audio || audio !== musicAudio || muted) return;
        if (!audio.paused && musicOn) return;

        if (audio.readyState < 1) {
            if (!audio._scpmWaitingForMetadata) {
                audio._scpmWaitingForMetadata = true;
                audio.addEventListener('loadedmetadata', function () {
                    audio._scpmWaitingForMetadata = false;
                    startMusicAudio(audio);
                }, { once: true });
            }
            return;
        }

        if (musicResumeTime > 0) {
            try {
                var target = musicResumeTime;
                if (Number.isFinite(audio.duration) && audio.duration > 0) {
                    target = Math.min(target, Math.max(0, audio.duration - 0.25));
                }
                audio.currentTime = target;
                musicResumeTime = 0;
            } catch (e) {}
        }

        var playPromise;
        try { playPromise = audio.play(); }
        catch (e) {
            musicOn = false;
            if (musicHasHandoff) musicShouldResume = true;
            updateMusicUI();
            return;
        }

        function playbackStarted() {
            if (audio !== musicAudio) return;
            musicOn = true;
            musicShouldResume = false;
            musicHasHandoff = true;
            try { localStorage.setItem('scpm_music_auto', '1'); } catch (e) {}
            saveMusicHandoff(true);
            setReel(true);
            updateMusicUI();
        }

        if (playPromise && typeof playPromise.then === 'function') {
            playPromise.then(playbackStarted).catch(function () {
                musicOn = false;
                if (musicHasHandoff) {
                    musicShouldResume = true;
                    musicResumeTime = Number(audio.currentTime) || musicResumeTime;
                    saveMusicHandoff(true);
                }
                updateMusicUI();
            });
        } else {
            playbackStarted();
        }
    }

    function playMusicIndex(index, play, startAt) {
        if (!MUSIC_PLAYLIST.length) return;
        index = ((index % MUSIC_PLAYLIST.length) + MUSIC_PLAYLIST.length) % MUSIC_PLAYLIST.length;
        musicIndex = index;
        musicResumeTime = Math.max(0, Number(startAt) || 0);
        try { localStorage.setItem('scpm_music_idx', String(musicIndex)); } catch (e) {}
        if (musicAudio) { try { musicAudio.pause(); } catch (e) {} }
        var url = MUSIC_PLAYLIST[musicIndex];
        try {
            musicAudio = new Audio(url);
            musicAudio.preload = 'auto';
            musicAudio.volume = MUSIC_VOL;
            musicAudio.addEventListener('timeupdate', function () { saveMusicHandoff(false); });
            musicAudio.addEventListener('ended', function () {
                musicShouldResume = false;
                musicResumeTime = 0;
                playMusicIndex(musicIndex + 1, true, 0);
            });
            musicAudio.addEventListener('error', function () {
                console.warn('[Sfx] music load error:', url);
                if (MUSIC_PLAYLIST.length > 1 && (musicOn || musicShouldResume)) {
                    setTimeout(function () { playMusicIndex(musicIndex + 1, true, 0); }, 500);
                }
            });
            if (play && !muted) {
                startMusicAudio(musicAudio);
            } else {
                musicOn = false;
                updateMusicUI();
                saveMusicHandoff(true);
            }
        } catch (e) { console.warn(e); }
    }

    function resumeMusicFromHandoff() {
        if (!musicShouldResume || muted || !MUSIC_PLAYLIST.length) return;
        if (musicIndex >= MUSIC_PLAYLIST.length) musicIndex = 0;
        if (!musicAudio) {
            playMusicIndex(musicIndex, true, musicResumeTime);
        } else {
            startMusicAudio(musicAudio);
        }
    }

    function setMusic(on) {
        if (muted) on = false;
        if (!on) {
            saveMusicHandoff(true);
            if (musicAudio) { try { musicAudio.pause(); } catch (e) {} }
            musicOn = false;
            musicShouldResume = false;
            musicHasHandoff = true;
            try { localStorage.setItem('scpm_music_auto', '0'); } catch (e) {}
            setReel(false);
            saveMusicHandoff(true);
            updateMusicUI();
            return;
        }

        try { localStorage.setItem('scpm_music_auto', '1'); } catch (e) {}
        musicHasHandoff = true;
        if (!musicAudio) {
            playMusicIndex(musicIndex, true, musicResumeTime);
            return;
        }
        startMusicAudio(musicAudio);
    }

    function nextTrack() {
        musicShouldResume = false;
        musicResumeTime = 0;
        musicHasHandoff = true;
        try { localStorage.setItem('scpm_music_auto', '1'); } catch (e) {}
        playMusicIndex(musicIndex + 1, true, 0);
    }
    function prevTrack() {
        musicShouldResume = false;
        musicResumeTime = 0;
        musicHasHandoff = true;
        try { localStorage.setItem('scpm_music_auto', '1'); } catch (e) {}
        playMusicIndex(musicIndex - 1, true, 0);
    }
    function isMusicOn() { return musicOn; }
    function getPlaylist() { return MUSIC_PLAYLIST.slice(); }
    function getTrackIndex() { return musicIndex; }

    function tryAutoStartMusic() {
        if (muted || musicOn || !MUSIC_PLAYLIST.length) return;
        if (musicShouldResume) {
            resumeMusicFromHandoff();
            return;
        }
        // Respect a pause made by the user on the previous side.
        if (musicHasHandoff) return;
        try { var auto = localStorage.getItem('scpm_music_auto') !== '0'; if (!auto) return; } catch (e) {}
        setMusic(true);
    }

    // The old HTML document is destroyed during A <-> B navigation. Save
    // the exact track and playback position before that happens.
    global.addEventListener('pagehide', function () { saveMusicHandoff(true); });
    global.addEventListener('beforeunload', function () { saveMusicHandoff(true); });
    document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'hidden') saveMusicHandoff(true);
    });

    function setMuted(v) {
        muted = !!v;
        try { localStorage.setItem('scpm_sfx_muted', muted ? '1' : '0'); } catch (e) {}
        if (muted) {
            saveMusicHandoff(true);
            setReel(false);
            if (musicAudio) { try { musicAudio.pause(); } catch (e) {} }
            musicOn = false;
            musicShouldResume = false;
            musicHasHandoff = true;
            saveMusicHandoff(true);
        }
        updateMusicUI();
    }

    function isMuted() { return muted; }

    // ---------- UI ----------
    function updateMusicUI() {
        var volIcon = document.getElementById('iconVolume');
        var muteIcon = document.getElementById('iconMute');
        var playIcon = document.getElementById('iconPlay');
        var pauseIcon = document.getElementById('iconPause');
        var playBtn = document.getElementById('btnMusicPlay');
        var toggleBtn = document.getElementById('btnMusicToggle');

        if (volIcon && muteIcon) {
            if (muted) {
                volIcon.style.display = 'none';
                muteIcon.style.display = 'block';
            } else {
                volIcon.style.display = 'block';
                muteIcon.style.display = 'none';
            }
        }

        if (playIcon && pauseIcon && playBtn) {
            if (musicOn) {
                playIcon.style.display = 'none';
                pauseIcon.style.display = 'block';
                playBtn.classList.add('active');
            } else {
                playIcon.style.display = 'block';
                pauseIcon.style.display = 'none';
                playBtn.classList.remove('active');
            }
        }

        if (toggleBtn) {
            toggleBtn.textContent = musicOn ? '🔊' : '🔇';
            toggleBtn.title = musicOn ? 'Пауза' : 'Включить музыку';
            toggleBtn.setAttribute('aria-pressed', musicOn ? 'true' : 'false');
            toggleBtn.classList.toggle('active', musicOn);
        }
    }

    function bindMusicButtons() {
        var muteBtn = document.getElementById('btnMusicMute');
        if (muteBtn && muteBtn.dataset.bound !== '1') {
            muteBtn.dataset.bound = '1';
            muteBtn.addEventListener('click', function () {
                unlock(true);
                setMuted(!isMuted());
                if (!isMuted() && !musicOn) setMusic(true);
            });
        }
        var playBtn = document.getElementById('btnMusicPlay');
        if (playBtn && playBtn.dataset.bound !== '1') {
            playBtn.dataset.bound = '1';
            playBtn.addEventListener('click', function () {
                unlock(true);
                if (isMuted()) setMuted(false);
                setMusic(!musicOn);
            });
        }
        var toggleBtn = document.getElementById('btnMusicToggle');
        if (toggleBtn && toggleBtn.dataset.bound !== '1') {
            toggleBtn.dataset.bound = '1';
            toggleBtn.addEventListener('click', function () {
                unlock(true);
                if (isMuted()) setMuted(false);
                setMusic(!musicOn);
            });
        }
        var prevBtn = document.getElementById('btnMusicPrev');
        if (prevBtn && prevBtn.dataset.bound !== '1') {
            prevBtn.dataset.bound = '1';
            prevBtn.addEventListener('click', function () { unlock(true); if (isMuted()) setMuted(false); prevTrack(); });
        }
        var nextBtn = document.getElementById('btnMusicNext');
        if (nextBtn && nextBtn.dataset.bound !== '1') {
            nextBtn.dataset.bound = '1';
            nextBtn.addEventListener('click', function () { unlock(true); if (isMuted()) setMuted(false); nextTrack(); });
        }
        updateMusicUI();
    }

    function boot() {
        bindMusicButtons();
        // First-gesture autoplay is handled by the global unlock listeners
        // above. Keeping a second pointerdown handler here would race with
        // the Side B play/pause button.
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();

    global.scpmSfx = {
        flip: flipCassette, buyPulse: buyPulse, buySuccess: buySuccess,
        setReel: setReel, isReelOn: isReelOn,
        setMusic: setMusic, isMusicOn: isMusicOn, setMusicVolume: function(v){ MUSIC_VOL = Math.max(0, Math.min(1, v)); if (musicAudio) musicAudio.volume = MUSIC_VOL; },
        setMuted: setMuted, isMuted: isMuted, unlock: unlock,
        nextTrack: nextTrack, prevTrack: prevTrack,
        getPlaylist: getPlaylist, getTrackIndex: getTrackIndex
    };
})(typeof window !== 'undefined' ? window : globalThis);
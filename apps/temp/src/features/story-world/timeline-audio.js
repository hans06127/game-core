// Verified local bytes only; background and event sound channels have separate lifetimes.
export function createTimelineAudio(loader, { createMedia = () => new Audio(), urls = URL, BlobClass = Blob, onError = () => {}, onStatus = () => {} } = {}) {
  let generation = 0, playing = false;
  const bytes = new Map(), channels = new Map();
  function pathFor(event) {
    const path = event.asset?.path;
    if (typeof path !== 'string' || !/^audio\/[A-Za-z0-9_ /.-]+\.(?:wav|mp3)$/i.test(path)
      || path.includes('..') || path.includes('//')) throw new Error('時間線音源路徑不符');
    return path;
  }
  function release(channel) {
    const entry = channels.get(channel);
    if (!entry) return;
    entry.active = false; entry.media.pause();
    try { entry.media.currentTime = 0; } catch { /* Media may not have metadata yet. */ }
    urls.revokeObjectURL(entry.url); channels.delete(channel);
  }
  function start(entry, speed = 1) {
    entry.active = true; entry.media.playbackRate = speed;
    Promise.resolve(entry.media.play()).then(() => {
      if (!playing || !entry.active || channels.get(entry.channel) !== entry) entry.media.pause();
      else onStatus({ channel: entry.channel, path: entry.path, state: 'playing' });
    }).catch(error => { if (entry.active && channels.get(entry.channel) === entry) onError(error); });
  }
  return {
    async prepare(events) {
      const token = generation;
      const paths = [...new Set(events.filter(e => e.operation !== 'stop').map(pathFor))];
      await Promise.all(paths.map(async path => {
        if (bytes.has(path)) return;
        const value = await loader.readBytes(path);
        if (token === generation) bytes.set(path, value);
      }));
      return token === generation;
    },
    cue(event, { play = playing, speed = 1 } = {}) {
      const channel = event.channel;
      if (!['event-wav', 'bgm'].includes(channel)) throw new Error('時間線音訊聲道不符');
      if (!['stop', 'loop', 'play', 'wav'].includes(event.operation)) throw new Error('未確認的音訊操作');
      if (event.operation === 'stop') { release(channel); return; }
      const path = pathFor(event), payload = bytes.get(path);
      if (!payload) throw new Error('時間線音源尚未驗證／載入');
      const current = channels.get(channel);
      if (channel === 'bgm' && current?.path === path && current.media.ended !== true) {
        if (play && !current.active) { playing = true; start(current, speed); }
        return;
      }
      release(channel);
      const url = urls.createObjectURL(new BlobClass([payload], { type: path.toLowerCase().endsWith('.mp3') ? 'audio/mpeg' : 'audio/wav' }));
      const media = createMedia(); media.src = url; media.loop = event.operation === 'loop';
      const entry = { channel, path, media, url, active: false }; channels.set(channel, entry);
      media.addEventListener('error', () => { if (channels.get(channel) === entry) onError(new Error('時間線音源無法解碼')); });
      if (play) { playing = true; start(entry, speed); }
    },
    pause() { playing = false; for (const entry of channels.values()) { entry.active = false; entry.media.pause(); } },
    resume(speed = 1) { playing = true; for (const entry of channels.values()) start(entry, speed); },
    setSpeed(speed) {
      if (!Number.isFinite(speed) || speed <= 0) throw new Error('播放速度不符');
      for (const entry of channels.values()) entry.media.playbackRate = speed;
    },
    status() { return [...channels.values()].map(entry => ({ channel: entry.channel, path: entry.path,
      playing: playing && entry.active && entry.media.paused !== true, currentTime: Number(entry.media.currentTime) || 0 })); },
    stop() { ++generation; playing = false; for (const channel of [...channels.keys()]) release(channel); },
    dispose() { this.stop(); bytes.clear(); },
  };
}

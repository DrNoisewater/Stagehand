'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

// Errors lose their extra fields when they cross the context bridge, so
// results travel as plain envelopes and the page unwraps them (js/api.js).
async function call(channel, ...args) {
  const r = await ipcRenderer.invoke(channel, ...args);
  return { __sh: true, ...(r || { ok: false, error: 'Something went wrong' }) };
}

const EVENTS = new Set(['nav:back', 'win:state', 'display:changed', 'audio:search', 
  'library:reset',
  'library:songs',
  'scan:progress',
  'stems:update',
  'stems:done',
  'stems:upgrade',
  'stems:model',
  'engine:progress',
  'singer:progress',
  'drumparts:update',
  'drumcharts:update',
  'tools:progress',
  'edit:progress',
  'engine:changed',
  'discover:progress',
  'discover:gaps',
  'import:update',
  'import:done',
  'pieces:added',
  'rocksmith:changed',
  'captures:change',
  'tones:progress',
  'room:change',
  'room:offer',
  'room:progress',
  'room:message',
  'updates:change',
  'updates:progress',
  'app:recovered',
  'finder:event',
  'companion:status',
  'companion:cmd',
  'questapp:status',
]);

contextBridge.exposeInMainWorld('stagehand', {
  app: {
    info: () => call('app:info'),
    log: () => call('app:log'),
    note: (text) => call('app:note', text),
    fullscreen: (on) => call('win:fullscreen', on),
    minimize: () => call('win:minimize'),
    maximize: () => call('win:maximize'),
    close: () => call('win:close'),
    winState: () => call('win:state'),
    activity: (text) => call('app:activity', text),
    display: () => call('display:info'),
    setDisplay: (patch) => call('display:set', patch),
    resetDisplay: () => call('display:reset'),
    displayWindow: (o) => call('display:window', o),
    restoreWindow: (before) => call('display:restore', before),
    flickerFix: (v) => call('display:flicker', v),
    restartApp: () => call('display:restart'),
    crashNote: () => call('app:crashNote'),
  },
  library: {
    get: () => call('library:get'),
    addFolder: (p) => call('library:addFolder', p),
    removeFolder: (p) => call('library:removeFolder', p),
    rescan: (opts) => call('library:rescan', opts),
    detect: () => call('library:detect'),
    removeSongs: (ids) => call('library:removeSongs', ids),
    findDuplicates: (stemIds) => call('dupes:find', stemIds),
    removeDuplicates: (pairs) => call('dupes:remove', pairs),
    undoDuplicates: (id) => call('dupes:undo', id),
  },
  songs: {
    setUser: (id, patch) => call('song:setUser', id, patch),
    played: (id) => call('song:played', id),
  },
  setlists: {
    create: (name) => call('setlist:create', name),
    rename: (id, name) => call('setlist:rename', id, name),
    remove: (id) => call('setlist:delete', id),
    add: (id, songIds) => call('setlist:add', id, songIds),
    removeSongs: (id, songIds) => call('setlist:remove', id, songIds),
  },
  edit: {
    save: (items) => call('edit:save', items),
    backups: (songId) => call('edit:backups', songId),
    restore: (songId, backupPath) => call('edit:restore', songId, backupPath),
  },
  audio: {
    prepare: (songId) => call('audio:prepare', songId),
    preview: (songId) => call('audio:preview', songId),
  },
  rig: {
    available: () => call('rig:available'),
    restartEngine: () => call('rig:restartEngine'),
    // The port arrives as a window message ('stagehand-rig-port'), since ports can't cross the bridge.
    connect: (kind) => ipcRenderer.send('rig:connect', kind),
  },
  cabs: {
    ensure: (id) => call('cabs:ensure',id),
    bytes: (id) => call('cabs:bytes',id),
  },
  captures: {
    get: () => call('captures:get'),
    assign: (ampKey, packId) => call('captures:assign', ampKey, packId),
    remove: (packId) => call('captures:remove', packId),
    setKind: (packId, kind) => call('captures:setKind', packId, kind),
    addFiles: (ampKey) => call('captures:addFiles', ampKey),
    setKey: (id) => call('captures:setKey', id),
    connect: () => call('captures:connect'),
    disconnect: () => call('captures:disconnect'),
    useBrowser: (on) => call('captures:useBrowser', on),
    get3k: (packKey, ampKey) => call('captures:get3k', packKey, ampKey),
    browse: (ampKey, opts) => call('captures:browse', ampKey, opts),
  },
  tones: {
    get: () => call('tones:get'),
    save: (tone) => call('tones:save', tone),
    remove: (id) => call('tones:remove', id),
    setSlot: (id, slot) => call('tones:setSlot', id, slot),
    seed: (list) => call('tones:seed', list),
    library: () => call('tones:library'),
  },
  multifx: {
    get: () => call('multifx:get'),
    save: (n, preset) => call('multifx:save', n, preset),
    remove: (n) => call('multifx:remove', n),
  },
  stats: {
    log: (session) => call('stats:log', session),
    summary: (period) => call('stats:summary', period),
    best: () => call('stats:best'),
  },
  coach: {
    data: () => call('coach:data'),
    learn: (names) => call('coach:learn', names),
  },
  career: {
    lifetime: () => call('career:lifetime'),
    backups: () => call('career:backups'),
    backup: () => call('career:backup'),
    export: () => call('career:export'),
  },
  dev: {
    enabled: () => call('dev:enabled'),
    levels: (op, ...args) => call('dev:levels', op, ...args),
    integrity: (fix) => call('dev:integrity', fix),
    balance: (days) => call('dev:balance', days),
    restore: (id) => call('dev:restore', id),
    testRecovery: () => call('dev:testRecovery'),
    clearRecent: (minutes) => call('dev:clearRecent', minutes),
    eraseLifetime: (phrase) => call('dev:eraseLifetime', phrase),
  },
  levels: {
    state: () => call('levels:state'),
    did: (id) => call('levels:did', id),
    title: (id) => call('levels:title', id),
  },
  clips: {
    prepare: () => call('clips:prepare'),
    source: () => call('clips:source'),
    save: (data, meta) => call('clips:save', data, meta),
    begin: (meta) => call('clips:begin', meta),
    chunk: (id, kind, data) => call('clips:chunk', id, kind, data),
    finish: (id, meta) => call('clips:finish', id, meta),
    cancel: (id) => call('clips:cancel', id),
  },
  exporter: {
    rocksmith: (songId, partId) => call('export:rocksmith', songId, partId),
    wwise: () => call('export:wwise'),
  },
  parts: {
    save: (part, pcm) => call('parts:save', part, pcm),
    get: (songId, id) => call('parts:get', songId, id),
    list: (songId) => call('parts:list', songId),
    audio: (songId, id) => call('parts:audio', songId, id),
    remove: (songId, id) => call('parts:remove', songId, id),
    saveAudio: (songId, id, variant, bytes) => call('parts:saveAudio', songId, id, variant, bytes),
    rename: (songId, id, name) => call('parts:rename', songId, id, name),
    draftAppend: (id, bytes, meta) => call('parts:draftAppend', id, bytes, meta),
    drafts: () => call('parts:drafts'),
    draftRead: (id) => call('parts:draftRead', id),
    draftDrop: (id) => call('parts:draftDrop', id),
    show: (songId, id) => call('parts:show', songId, id),
  },
  pieces: {
    list: () => call('pieces:list'),
    get: (id) => call('pieces:get', id),
    import: (paths) => call('pieces:import', paths),
    edit: (id, patch) => call('pieces:edit', id, patch),
    remove: (id) => call('pieces:remove', id),
    favourite: (id, on) => call('pieces:favourite', id, on),
    played: (id, r) => call('pieces:played', id, r),
    watch: () => call('pieces:watch'),
  },
  takes: {
    list: () => call('takes:list'),
    save: (take) => call('takes:save', take),
    remove: (id) => call('takes:remove', id),
    rename: (id, name) => call('takes:rename', id, name),
  },
  updates: {
    state: () => call('updates:state'),
    check: () => call('updates:check'),
    download: () => call('updates:download'),
    install: () => call('updates:install'),
  },
  room: {
    get: () => call('room:get'),
    setName: (name) => call('room:setName', name),
    leave: () => call('room:leave'),
    send: (to, text, about) => call('room:send', to, text, about),
    hide: (addr, on) => call('room:hide', addr, on),
    share: (id, on) => call('room:share', id, on),
    connect: (addr, sdp) => call('room:connect', addr, sdp),
    answer: (conn, sdp) => call('room:answer', conn, sdp),
    hostList: () => call('room:hostList'),
    hostRead: (id, part, offset, length) => call('room:hostRead', id, part, offset, length),
  },

  tab: {
    list: (songId) => call('tab:list', songId),
    load: (songId, arrId) => call('tab:load', songId, arrId),
    vocals: (songId) => call('tab:vocals', songId),
    vocalDiff: (lyrics) => call('tab:vocalDiff', lyrics),
  },
  stems: {
    status: (songId) => call('stems:status', songId),
    request: (songIds, opts) => call('stems:request', songIds, opts),
    prioritize: (id, opts) => call('stems:prioritize', id, opts),
    ahead: (id) => call('stems:ahead', id),
    playing: (on) => call('stems:playing', on),
    note: (text) => call('stems:note', text),
    cancel: (songId) => call('stems:cancel', songId),
    remove: (songId) => call('stems:remove', songId),
    queue: () => call('stems:queue'),
    store: (songId, model, name, ext, bytes) => call('stems:store', songId, model, name, ext, bytes),
    finish: (songId, model, format) => call('stems:finish', songId, model, format),
    formats: () => call('stems:formats'),
    upgrade: (songId) => call('stems:upgrade', songId),
    upgradeCancel: (songId) => call('stems:upgradeCancel', songId),
  },
  engine: {
    status: (refresh) => call('engine:status', refresh),
    gpu: () => call('engine:gpu'),
    setup: (opts) => call('engine:setup', opts),
    cancel: () => call('engine:cancel'),
    remove: () => call('engine:remove'),
  },
  ways: {
    get: () => call('ways:get'),
  },
  pianoparts: {
    list: () => call('pianoparts:list'),
    get: (songId, kind) => call('pianoparts:get', songId, kind),
    put: (songId, kind, rev, value) => call('pianoparts:put', songId, kind, rev, value),
  },
  drumcharts: {
    overview: () => call('drumcharts:overview'),
    grab: (songIds) => call('drumcharts:grab', songIds),
    stop: () => call('drumcharts:stop'),
  },
  drumparts: {
    chart: (songId) => call('drumparts:chart', songId),
    write: (songId, sound) => call('drumparts:write', songId, sound),
    status: (songId) => call('drumparts:status', songId),
    cancel: (songId) => call('drumparts:cancel', songId),
  },
  singer: {
    status: () => call('singer:status'),
    get: () => call('singer:get'),
    remove: () => call('singer:remove'),
  },
  tools: {
    vgmstream: () => call('tools:vgmstream'),
    installVgmstream: () => call('tools:installVgmstream'),
  },
  // the Quest app, put on the headset over USB
  questapp: {
    status: () => call('questapp:status'),
    install: () => call('questapp:install'),
    cancel: () => call('questapp:cancel'),
  },
  // 4.16: the Quest companion
  companion: {
    status: () => call('companion:status'),
    setOn: (on) => call('companion:setOn', on),
    forget: (id) => call('companion:forget', id),
    newCode: () => call('companion:newCode'),
    tryCode: (id) => call('companion:tryCode', id), // a headset the newest Stagehand didn't work on gets it once more
    askVr: () => call('companion:askVr'),
    allowFirewall: () => call('companion:allowFirewall'),
    state: (st) => ipcRenderer.send('companion:state', st),
    chart: (ch) => ipcRenderer.send('companion:chart', ch),
    audio: (a) => ipcRenderer.send('companion:audio', a), // 4.58: the song, for the headset's speakers
    live: (m) => ipcRenderer.send('companion:live', m), // 4.58: your piano's keys, the moment they move
  },
  settings: {
    get: () => call('settings:get'),
    set: (patch) => call('settings:set', patch),
  },
  rocksmith: {
    read: () => call('rs:read'),
    pickGame: () => call('rs:gameDir'),
  },
  discover: {
    search: (q) => call('discover:search', q),
    hear: (song) => call('discover:hear', song),
    hearClip: (url) => call('discover:hearClip', url),
    recent: () => call('discover:recent'),
    clearRecent: () => call('discover:clearRecent'),
    artist: (opts) => call('discover:artist', opts),
    gaps: () => call('discover:gaps'),
    checkGaps: (opts) => call('discover:checkGaps', opts),
    cancelGaps: () => call('discover:cancelGaps'),
    wanted: () => call('discover:wanted'),
    addWanted: (items) => call('discover:addWanted', items),
    removeWanted: (ids) => call('discover:removeWanted', ids),
    clearFound: () => call('discover:clearFound'),
    copy: (text) => call('discover:copy', text),
    customsforge: (opts) => call('discover:customsforge', opts),
    finder: (item) => call('finder:open', item),
    // 4.25: the run is over (the finder celebrates, then closes); the Updated CDLC list; statuses; official DLC
    finderDone: (summary) => call('finder:done', summary),
    finderUpdates: () => call('finder:updates'),
    setStatus: (ids, status) => call('discover:setStatus', { ids, status }),
    official: () => call('discover:official'),
    gapSongs: (o) => call('discover:gapSongs', o),
    requestOfficial: (req) => call('discover:requestOfficial', req),
    updates: () => call('discover:updates'),
    clearUpdates: (keys) => call('discover:clearUpdates', keys),
  },
  imports: {
    status: () => call('import:status'),
    configure: (patch) => call('import:configure', patch),
    files: (paths) => call('import:files', paths),
    waiting: (paths) => call('import:waiting', paths),
    undo: (id) => call('import:undo', id),
    retryLists: () => call('import:retryLists'),
    clearHistory: () => call('import:clearHistory'),
    pickFolder: (which) => call('import:pickFolder', which),
    scanPC: () => call('import:scanPC'),
    readySongs: () => call('guide:readySongs'),
  },
  // Paths of files dropped on the window (for importing songs).
  pathFor: (file) => {
    try {
      return webUtils.getPathForFile(file) || null;
    } catch (_) {
      return null;
    }
  },
  organize: {
    preview: (opts) => call('organize:preview', opts),
    apply: (items) => call('organize:apply', items),
    undo: () => call('organize:undo'),
    last: () => call('organize:last'),
  },
  shell: {
    showItem: (p) => call('shell:showItem', p),
    openPath: (p) => call('shell:openPath', p),
    openExternal: (url) => call('shell:openExternal', url),
  },
  dialog: {
    pickFile: (opts) => call('dialog:pickFile', opts),
  },
  cache: {
    info: () => call('cache:info'),
    clear: (which) => call('cache:clear', which),
  },
  coverUrl: (groupId, size = 250) => `stagehand://cover/${groupId}?size=${size}`,
  takeUrl: (id) => `stagehand://take/${id}`,
  artUrl: (song, size = 256) => `stagehand://art/${song.id}?size=${size}&v=${Math.round(song.mtimeMs || 0)}`,
  on(channel, cb) {
    if (!EVENTS.has(channel)) throw new Error(`Unknown event ${channel}`);
    const h = (_e, payload) => cb(payload);
    ipcRenderer.on(channel, h);
    return () => ipcRenderer.removeListener(channel, h);
  },
});

// Hand MessagePorts for the native rig to the page.
ipcRenderer.on('rig:port', (e, msg) => {
  window.postMessage({ type: 'stagehand-rig-port', kind: msg && msg.kind }, '*', e.ports);
});

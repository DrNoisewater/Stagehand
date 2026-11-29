'use strict';
/**
 * Multi-FX: your own presets (multifx.json in the app's data folder).
 * 50 of them, numbered 1–50 (U01–U50 on the unit's screen). The factory presets are not stored:
 * they are made from the Famous tones in the app.
 *
 * A preset: { name, kind: 'guitar'|'bass', gear: [...], cabId, ir, autoCab, capture, updatedAt }
 */
const { readJson, writeJsonAtomic } = require('../core/files');
const { cleanGear } = require('./tones');

const SLOTS = 50;

class MultiFxStore {
  constructor(file) {
    this.file = file;
    this.data = { user: {} };
    this._timer = null;
  }

  async load() {
    const d = await readJson(this.file, null);
    if (d && d.user && typeof d.user === 'object') this.data = { user: d.user };
    return this.get();
  }

  get() {
    return { user: this.data.user };
  }

  /** Puts a sound in your preset n (1–50), replacing what was there. */
  save(n, preset) {
    n = Math.round(Number(n));
    if (!(n >= 1 && n <= SLOTS)) throw new Error('Choose a preset from 1 to 50.');
    if (!preset || typeof preset !== 'object') throw new Error('No sound to store.');
    const gear = cleanGear(preset.gear);
    if (!gear.length) throw new Error('A preset needs at least an amp or a pedal.');
    const capture = typeof preset.capture === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(preset.capture) ? preset.capture : null;
    const cabId = typeof preset.cabId === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(preset.cabId) ? preset.cabId : null;
    const ir = typeof preset.ir === 'string' && preset.ir ? preset.ir.slice(0, 1000) : null;
    const p = {
      name: String(preset.name || '').trim().slice(0, 40) || 'My sound',
      kind: preset.kind === 'bass' ? 'bass' : 'guitar',
      gear,
      cabId,
      ir,
      autoCab: preset.autoCab !== false,
      capture,
      updatedAt: Date.now(),
    };
    this.data.user[String(n)] = p;
    this.saveSoon();
    return p;
  }

  remove(n) {
    delete this.data.user[String(Math.round(Number(n)))];
    this.saveSoon();
    return true;
  }

  saveSoon() {
    clearTimeout(this._timer);
    this._timer = setTimeout(() => this.flush().catch(() => {}), 250);
  }

  async flush() {
    clearTimeout(this._timer);
    await writeJsonAtomic(this.file, this.data);
  }
}

module.exports = { MultiFxStore, SLOTS };

// EMBERFALL — input.js: keyboard + mouse.
// WASD/arrows move, E gather/interact, Space or click swing the axe, 1-5 use
// the hotbar, B build menu, C craft menu, P pause, M mute, I inventory detail,
// Enter start/confirm, R restart. Mouse aim: the player faces the cursor.
// Every key is lowercased before matching (arrows and Shift included).
'use strict';

/* global AudioSys */

const Input = {
  keys: {},
  mouse: { x: 640, y: 360, down: false, clicked: false },
  // Callbacks the game wires up in main.js.
  onKey: null,
  onClick: null,

  attach(canvas) {
    window.addEventListener('keydown', (e) => {
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key.toLowerCase();
      // Keep arrows/space from scrolling the page.
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (!e.repeat) {
        this.keys[k] = true;
        AudioSys.init(); AudioSys.resume();
        if (this.onKey) this.onKey(k, true);
      }
    });
    window.addEventListener('keyup', (e) => {
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key.toLowerCase();
      this.keys[k] = false;
    });
    canvas.addEventListener('mousemove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = (e.clientX - r.left) * (canvas.width / r.width);
      this.mouse.y = (e.clientY - r.top) * (canvas.height / r.height);
    });
    canvas.addEventListener('mousedown', (e) => {
      this.mouse.down = true;
      this.mouse.clicked = true;
      const r = canvas.getBoundingClientRect();
      this.mouse.x = (e.clientX - r.left) * (canvas.width / r.width);
      this.mouse.y = (e.clientY - r.top) * (canvas.height / r.height);
      AudioSys.init(); AudioSys.resume();
      if (this.onClick) this.onClick(this.mouse.x, this.mouse.y);
    });
    window.addEventListener('mouseup', () => { this.mouse.down = false; });
    window.addEventListener('blur', () => { this.keys = {}; this.mouse.down = false; });
  },

  down(...names) { return names.some((n) => !!this.keys[n]); },
  consumeClick() { const c = this.mouse.clicked; this.mouse.clicked = false; return c; },
};

if (typeof module !== 'undefined') module.exports = { Input };

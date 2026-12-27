const { EventEmitter } = require('node:events');

const emitter = new EventEmitter();
emitter.setMaxListeners(0);

module.exports = {
  emit: (type, payload) => emitter.emit('event', { type, ...payload }),
  subscribe(listener) {
    emitter.on('event', listener);
    return () => emitter.off('event', listener);
  },
};

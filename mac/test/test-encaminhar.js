// Copies inside Telegram, with the real library and a pretend server answer.
const assert = require('assert'), { Api } = require('telegram'), { forwardMessages } = require('telegram/client/messages'), { _getResponseMessage } = require('telegram/client/messageParse'), bigInt = require('big-integer');
const mod = require('../src/telegram'), T = typeof mod === 'function' ? mod : Object.values(mod).find((x) => typeof x === 'function' && x.prototype.encaminhar);
(async () => {
  let some = 0;
  const canal = (id) => new Api.InputPeerChannel({ channelId: bigInt(id), accessHash: bigInt(1) });
  const client = { _log: { warn() {} }, getInputEntity: async (e) => e, getPeerId: async () => '-1001', _getResponseMessage(q, r, e) { return _getResponseMessage(client, q, r, e); }, forwardMessages: (e, o) => forwardMessages(client, e, o),
    async invoke(q) {
      q.randomId = q.randomId || q.id.map((_, i) => bigInt(900 + i));
      const ups = []; q.id.forEach((id, i) => { if (id === some) return; const m = new Api.Message({ id: id + 1000, peerId: new Api.PeerChannel({ channelId: bigInt(2) }), message: '', date: 1 }); m._finishInit = () => {}; ups.unshift(new Api.UpdateMessageID({ id: id + 1000, randomId: q.randomId[i] }), new Api.UpdateNewChannelMessage({ message: m, pts: 1, ptsCount: 1 })); });
      return new Api.Updates({ updates: ups, users: [], chats: [], date: 1, seq: 0 });
    } };
  const tg = { client, floodWait: { run: (_, f) => f() }, _peerDe: (r) => canal(r.id), peer: canal(1) }, leva = (ids) => T.prototype.encaminhar.call(tg, { id: 1 }, ids, { id: 2 });
  assert.deepStrictEqual(await leva([5]), [1005]);
  assert.deepStrictEqual(await leva([5, 9, 7]), [1005, 1009, 1007], 'each copy belongs to its own original');
  some = 9; assert.deepStrictEqual(await leva([5, 9, 7]), [1005, null, 1007], 'a missing one is noticed');
  console.log('OK: encaminhar');
})().catch((e) => { console.error(e); process.exit(1); });

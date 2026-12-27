const dns = require('node:dns/promises');
const { BlockList } = require('node:net');
const { badRequest } = require('./errors');

const blocked = new BlockList();
[['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.168.0.0', 16]].forEach(([net, prefix]) => blocked.addSubnet(net, prefix, 'ipv4'));
[['::1', 128], ['fc00::', 7], ['fe80::', 10]].forEach(([net, prefix]) => blocked.addSubnet(net, prefix, 'ipv6'));

async function assertPublicUrl(raw) {
  const url = new URL(raw);
  if (url.protocol !== 'https:') throw badRequest('url must use https');
  const addresses = await dns.lookup(url.hostname.replace(/^\[|\]$/g, ''), { all: true }).catch(() => []);
  if (!addresses.length) throw badRequest('url host does not resolve');
  if (addresses.some(a => blocked.check(a.address, a.family === 6 ? 'ipv6' : 'ipv4'))) throw badRequest('url host is not allowed');
}

module.exports = { assertPublicUrl };

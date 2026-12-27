const jwt = require('jsonwebtoken');
const config = require('../config');

const OPTIONS = { issuer: 'workhub' };

function issue(user, claims, expiresIn) {
  return jwt.sign({ sub: String(user.id), sv: user.session_version, ...claims }, config.jwtSecret, {
    ...OPTIONS, algorithm: 'HS256', expiresIn,
  });
}

const verify = token => jwt.verify(token, config.jwtSecret, { ...OPTIONS, algorithms: ['HS256'] });

module.exports = {
  verify,
  issueSession: user => issue(user, {}, '12h'),
  issueShare: (user, share) => issue(user, { doc: share.document_id, share: share.id }, '30d'),
};

const express = require('express');
const morgan = require('morgan');
const path = require('path');
const session = require('express-session');
const apiRouter = require('./routes/api');
const { getDB } = require('./lib/dbConnect');
const { UPLOADS_DIR } = require('./lib/sandbox');
const { securityHeaders } = require('./lib/securityHeaders');

const app = express();

app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(morgan('dev'));
app.use(securityHeaders);
// Express's own parsers (body-parser underneath). express-session reads its
// cookie itself, so nothing here needs cookie-parser.
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(session({
  resave: false,
  saveUninitialized: false,
  secret: process.env.SESSION_SECRET || 'bargain-dev-secret',
  proxy: true,
  cookie: {
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 24 * 60 * 60 * 1000,
  },
}));

app.use(express.static(path.join(__dirname, 'public')));
app.use('/api', apiRouter);

// A visitor's photos are private to their sandbox, like their listings.
app.get('/uploads/:file', async (req, res) => {
  try {
    const db = await getDB();
    const owner = req.session.sandbox && await db.collection('listings').findOne({
      sandbox: req.session.sandbox,
      images: '/uploads/' + req.params.file,
    });
    if (!owner) return res.status(404).end();
    res.sendFile(path.join(UPLOADS_DIR, path.basename(req.params.file)));
  } catch (err) {
    res.status(500).end();
  }
});

// Every page is / with its route in the hash, so any other path is missing:
// a 404, with the app's own not-found page.
app.use((req, res) => {
  res.status(404).sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Listen only when run directly (node server.js); tests import the app instead.
if (require.main === module) {
  const port = process.env.PORT || 3000;
  app.listen(port, () => {
    console.log(`BarGain running at http://localhost:${port}`);
  });
}

module.exports = app;

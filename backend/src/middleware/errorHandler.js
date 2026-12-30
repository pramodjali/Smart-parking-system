export function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

export function errorHandler(err, _req, res, _next) {
  if (err?.status) {
    return res.status(err.status).json({ error: err.message, details: err.details || undefined });
  }
  if (err?.name === 'ValidationError') {
    const messages = Object.values(err.errors).map(e => e.message);
    return res.status(400).json({ error: messages[0] || 'Validation failed.', details: messages });
  }
  if (err?.code === 11000) {
    const field = Object.keys(err.keyPattern || {})[0] || 'field';
    return res.status(409).json({ error: `Duplicate value for ${field}.` });
  }
  console.error('Unhandled API error:', err);
  return res.status(500).json({ error: 'Internal server error.' });
}

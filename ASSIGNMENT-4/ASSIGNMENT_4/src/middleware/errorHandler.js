/**
 * Express global error-handling middleware.
 */
function errorHandler(err, req, res, next) {
  console.error('[error]', err.stack || err.message);
  const status = err.status || 500;
  res.status(status).json({
    message: err.message || 'Internal server error',
  });
}

module.exports = errorHandler;

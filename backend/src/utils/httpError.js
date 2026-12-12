/** Error carrying an HTTP status; the central error handler turns it into a JSON response. */
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
    this.expose = true; // message is safe to show to the client
  }
}

module.exports = { HttpError };

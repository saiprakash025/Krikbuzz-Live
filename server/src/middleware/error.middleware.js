export default function errorMiddleware(error, _request, response, _next) {
  let statusCode = error.statusCode || 500;
  let code = error.code || "INTERNAL_ERROR";
  let message = error.message || "Unexpected server error";

  if (error?.type === "entity.parse.failed") {
    statusCode = 400;
    code = "MALFORMED_JSON";
    message = "Malformed JSON request";
  }

  if (statusCode === 500) {
    code = "INTERNAL_ERROR";
    message = "Unexpected server error";
  }

  const body = {
    error: {
      code,
      message
    }
  };

  if (error.details && statusCode === 400) {
    body.error.details = error.details;
  }

  if (
    error.code === "SIMULATION_FAILED" &&
    error.details?.progress
  ) {
    body.error.progress = error.details.progress;
  }

  response.status(statusCode).json(body);
}

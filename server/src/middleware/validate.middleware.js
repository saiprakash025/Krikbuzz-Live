export default function validate(schema) {
  return (request, _response, next) => {
    const result = schema.safeParse(request.body);

    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: issue.path.join(".") || "body",
        message: issue.message
      }));
      const error = new Error("Validation failed");
      error.statusCode = 400;
      error.code = "VALIDATION_ERROR";
      error.details = details;
      return next(error);
    }

    request.body = result.data;
    return next();
  };
}

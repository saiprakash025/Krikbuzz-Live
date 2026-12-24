export default function validate(schema, source = "body") {
  return (request, _response, next) => {
    const value = source === "query" ? request.query : request[source];
    const result = schema.safeParse(value);

    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: issue.path.join(".") || source,
        message: issue.message
      }));
      const error = new Error("Validation failed");
      error.statusCode = 400;
      error.code = "VALIDATION_ERROR";
      error.details = details;
      return next(error);
    }

    if (source === "query") {
      request.validatedQuery = result.data;
    } else {
      request[source] = result.data;
    }
    return next();
  };
}

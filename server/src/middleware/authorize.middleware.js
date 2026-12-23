export default function authorize(...allowedRoles) {
  return (request, _response, next) => {
    if (!request.user || !allowedRoles.includes(request.user.role)) {
      const error = new Error("Forbidden");
      error.statusCode = 403;
      error.code = "FORBIDDEN";
      return next(error);
    }
    return next();
  };
}

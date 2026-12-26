import { resolveMatch } from "../services/matchResolver.service.js";

export default async function resolveMatchParam(request, _response, next) {
  try {
    request.resolvedMatch = await resolveMatch(request.params.id);
    next();
  } catch (error) {
    next(error);
  }
}

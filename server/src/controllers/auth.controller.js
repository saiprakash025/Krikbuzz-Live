import * as authService from "../services/auth.service.js";

export async function signup(request, response, next) {
  try {
    const result = await authService.signup(request.body, request.app.locals.config);
    response.status(201).json(result);
  } catch (error) {
    next(error);
  }
}

export async function login(request, response, next) {
  try {
    const result = await authService.login(request.body, request.app.locals.config);
    response.status(200).json(result);
  } catch (error) {
    next(error);
  }
}

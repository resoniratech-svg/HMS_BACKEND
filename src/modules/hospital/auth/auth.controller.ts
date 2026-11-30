import { Request, Response, NextFunction } from 'express';
import * as authService from './auth.service';
import { env } from '../../../config/env';

const REFRESH_COOKIE = 'refresh_token';

function cookieOptions(expiresAt: Date) {
  return {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: (env.NODE_ENV === 'production' ? 'strict' : 'lax') as 'strict' | 'lax',
    expires: expiresAt,
    path: '/',
  };
}

export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await authService.login(req.body, req.ip, req.headers['user-agent']);
    res.cookie(REFRESH_COOKIE, result.refreshToken, cookieOptions(result.refreshExpiresAt));
    res.json({
      success: true,
      data: {
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
        mustChangePassword: result.mustChangePassword,
        user: result.user,
        hospital: result.hospital,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function refresh(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const token = req.body?.refreshToken || req.cookies.refresh_token || req.cookies.refreshToken;
    if (!token) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Refresh token required' });
      return;
    }
    const result = await authService.refreshAccessToken(token, req.ip);
    res.cookie(REFRESH_COOKIE, result.newRefreshToken, cookieOptions(result.expiresAt));
    res.json({
      success: true,
      data: {
        accessToken: result.accessToken,
        refreshToken: result.newRefreshToken,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function logout(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const token = req.cookies.refresh_token || req.cookies.refreshToken || req.body?.refreshToken;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    if (token && userId) {
      await authService.logout(token, userId, req.ip);
    }
    res.clearCookie('refresh_token', { path: '/api/v1/hospital/auth' });
    res.clearCookie('refreshToken', { path: '/api/v1/hospital/auth' });
    res.json({ success: true, message: 'Logged out successfully' });
  } catch (err) {
    next(err);
  }
}

export async function logoutAll(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    if (userId) {
      await authService.logoutAll(userId, req.ip);
    }
    res.clearCookie('refresh_token', { path: '/api/v1/hospital/auth' });
    res.clearCookie('refreshToken', { path: '/api/v1/hospital/auth' });
    res.json({ success: true, message: 'Logged out from all sessions' });
  } catch (err) {
    next(err);
  }
}

export async function forgotPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await authService.forgotPassword(req.body, req.ip);
    res.json({
      success: true,
      message: 'If an account exists, instructions and a temporary password have been sent to the registered email address.',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function changePassword(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    if (!userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }
    const currentRefresh = req.cookies.refresh_token || req.cookies.refreshToken || req.body?.refreshToken;
    await authService.changePassword(userId, req.body, req.ip, req.headers['user-agent'], currentRefresh);
    res.json({ success: true, message: 'Password changed successfully' });
  } catch (err) {
    next(err);
  }
}

export async function getMe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    if (!userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }
    const profile = await authService.getProfile(userId);
    res.json({ success: true, data: profile });
  } catch (err) {
    next(err);
  }
}

export async function updateMe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    if (!userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }
    const updated = await authService.updateProfile(userId, req.body, userId);
    res.json({ success: true, message: 'Profile updated successfully', data: updated });
  } catch (err) {
    next(err);
  }
}

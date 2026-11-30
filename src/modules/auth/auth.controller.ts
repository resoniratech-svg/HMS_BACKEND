import { Request, Response } from 'express';
import * as authService from './auth.service';
import { PERMISSIONS } from '../../config/permissions';

export async function loginController(req: Request, res: Response): Promise<void> {
  try {
    const ip = req.ip;
    const userAgent = req.headers['user-agent'];
    const result = await authService.login(req.body, ip, userAgent);

    // Set refresh token as httpOnly cookie
    res.cookie('refresh_token', result.refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      expires: result.refreshExpiresAt,
      path: '/api/v1/superadmin/auth',
    });

    res.json({
      success: true,
      data: {
        accessToken: result.accessToken,
        mustChangePassword: result.mustChangePassword,
        user: result.user,
      },
    });
  } catch (err: unknown) {
    const e = err as { status?: number; code?: string; message?: string };
    res.status(e.status ?? 500).json({ success: false, code: e.code ?? 'ERROR', message: e.message ?? 'Login failed' });
  }
}

export async function refreshController(req: Request, res: Response): Promise<void> {
  try {
    const rawToken = req.cookies?.refresh_token as string | undefined;
    if (!rawToken) {
      res.status(401).json({ success: false, code: 'MISSING_REFRESH_TOKEN', message: 'No refresh token' });
      return;
    }
    const result = await authService.refreshAccessToken(rawToken, req.ip);

    res.cookie('refresh_token', result.newRefreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      expires: result.expiresAt,
      path: '/api/v1/superadmin/auth',
    });

    res.json({ success: true, data: { accessToken: result.accessToken } });
  } catch (err: unknown) {
    const e = err as { status?: number; code?: string; message?: string };
    res.status(e.status ?? 401).json({ success: false, code: e.code ?? 'ERROR', message: e.message });
  }
}

export async function logoutController(req: Request, res: Response): Promise<void> {
  try {
    const rawToken = req.cookies?.refresh_token as string | undefined;
    if (rawToken && req.user) {
      await authService.logout(rawToken, req.user.sub, req.ip);
    }
    res.clearCookie('refresh_token', { path: '/api/v1/superadmin/auth' });
    res.json({ success: true, message: 'Logged out' });
  } catch {
    res.json({ success: true, message: 'Logged out' });
  }
}

export async function logoutAllController(req: Request, res: Response): Promise<void> {
  try {
    if (req.user) {
      await authService.logoutAll(req.user.sub, req.ip);
    }
    res.clearCookie('refresh_token', { path: '/api/v1/superadmin/auth' });
    res.json({ success: true, message: 'All sessions terminated' });
  } catch {
    res.json({ success: true, message: 'All sessions terminated' });
  }
}

export async function forgotPasswordController(req: Request, res: Response): Promise<void> {
  try {
    const result = await authService.forgotPassword(req.body, req.ip, req.headers['user-agent']);
    // The same message for every account, so it reveals neither existence nor role
    res.json({
      success: true,
      message: `If an account exists, a temporary password has been sent to the registered email (${result.maskedEmail}). `
        + 'Hospital admin accounts receive it once the platform team approves the request.',
    });
  } catch (err: unknown) {
    const e = err as { status?: number; code?: string; message?: string };
    res.status(e.status ?? 500).json({ success: false, code: e.code ?? 'ERROR', message: e.message });
  }
}

export async function changePasswordController(req: Request, res: Response): Promise<void> {
  try {
    const currentToken = req.cookies?.refresh_token as string | undefined;
    await authService.changePassword(req.user!.sub, req.body, req.ip, req.headers['user-agent'], currentToken);
    res.json({ success: true, message: 'Password changed successfully. Other sessions have been signed out.' });
  } catch (err: unknown) {
    const e = err as { status?: number; code?: string; message?: string };
    res.status(e.status ?? 400).json({ success: false, code: e.code ?? 'ERROR', message: e.message });
  }
}

export async function getMeController(req: Request, res: Response): Promise<void> {
  try {
    const profile = await authService.getProfile(req.user!.sub);
    // Per-module access for the frontend menus (spec 3.5 "profile and permissions")
    res.json({ success: true, data: { ...profile, permissions: PERMISSIONS[profile.role] ?? null } });
  } catch {
    res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'User not found' });
  }
}

export async function updateMeController(req: Request, res: Response): Promise<void> {
  try {
    await authService.updateProfile(req.user!.sub, req.body, req.user!.sub);
    res.json({ success: true, message: 'Profile updated' });
  } catch (err: unknown) {
    const e = err as { status?: number; code?: string; message?: string };
    res.status(e.status ?? 400).json({ success: false, code: e.code ?? 'ERROR', message: e.message });
  }
}

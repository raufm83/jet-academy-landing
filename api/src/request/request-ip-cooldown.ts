import { HttpException, HttpStatus } from '@nestjs/common';
import type { Request } from 'express';
import { isIP } from 'node:net';

const COOLDOWN_MS = 60 * 60 * 1000;
const SWEEP_INTERVAL_MS = 60 * 1000;

export function getClientIp(req: Request): string {
  // The public Nginx proxy overwrites X-Real-IP and the API port is bound to loopback.
  const forwarded = req.get('x-real-ip')?.trim();
  const ip = forwarded && isIP(forwarded) ? forwarded : req.socket.remoteAddress;
  return ip?.toLowerCase().replace(/^::ffff:(?=\d)/, '') ?? 'unknown';
}

export class RequestIpCooldown {
  private readonly pending = new Set<string>();
  private readonly expiresAt = new Map<string, number>();
  private nextSweepAt = 0;

  async run<T>(ip: string, submit: () => Promise<T>): Promise<T> {
    const now = Date.now();
    if (now >= this.nextSweepAt) {
      for (const [key, expiry] of this.expiresAt) {
        if (expiry <= now) this.expiresAt.delete(key);
      }
      this.nextSweepAt = now + SWEEP_INTERVAL_MS;
    }

    if (this.pending.has(ip) || (this.expiresAt.get(ip) ?? 0) > now) {
      throw new HttpException(
        { message: 'REQUEST_IP_COOLDOWN' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    this.pending.add(ip);
    try {
      const result = await submit();
      this.expiresAt.set(ip, Date.now() + COOLDOWN_MS);
      return result;
    } finally {
      this.pending.delete(ip);
    }
  }
}

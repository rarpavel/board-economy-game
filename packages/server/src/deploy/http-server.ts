import type { Server as HttpServer, IncomingMessage } from 'node:http';
import type { Server } from '@colyseus/core';

/** The node HTTP server under a Colyseus server built by `createGameServer` (WebSocket transport). */
export function httpServerOf(server: Server): HttpServer {
  const http = server.transport.server;
  if (http === undefined || !('emit' in http)) throw new Error('game server has no HTTP server');
  return http as HttpServer;
}

type Emit = (event: string, ...args: unknown[]) => boolean;

/**
 * Runs `handle` before every listener of 'request' / 'upgrade' (like `guardHttpServer`). `handle` returns true when it
 * answered; otherwise it calls `next()` (now or later) to let the request through.
 */
export function interceptHttp(
  http: HttpServer,
  handle: (event: 'request' | 'upgrade', args: unknown[], next: () => void) => void,
): void {
  const emit = http.emit.bind(http) as Emit;
  http.emit = ((event: string, ...args: unknown[]): boolean => {
    if (event !== 'request' && event !== 'upgrade') return emit(event, ...args);
    handle(event, args, () => {
      emit(event, ...args);
    });
    return true;
  }) as HttpServer['emit'];
}

export function pathOf(req: IncomingMessage): string {
  return new URL(req.url ?? '/', 'http://localhost').pathname;
}

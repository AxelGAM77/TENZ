#!/usr/bin/env python3
"""Servidor estático de desarrollo para TENZ.

Sirve `frontend/` (nunca la raíz del repo, que expondría backend/.env) y envía
cabeceras no-cache para HTML/JS/CSS, de modo que al editar archivos el navegador
no se quede con versiones viejas.

Uso:  python3 scripts/static-server.py [puerto]
"""

import http.server
import os
import sys

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
ROOT = os.path.normpath(
    os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'frontend')
)

NO_CACHE_EXT = ('.html', '.js', '.css', '.json')


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        path = self.path.split('?', 1)[0].split('#', 1)[0]
        if path.endswith(NO_CACHE_EXT):
            self.send_header('Cache-Control', 'no-store, must-revalidate')
            self.send_header('Pragma', 'no-cache')
            self.send_header('Expires', '0')
        super().end_headers()

    def log_message(self, fmt, *args):
        sys.stderr.write('%s - %s\n' % (self.address_string(), fmt % args))


def main():
    with http.server.ThreadingHTTPServer(('0.0.0.0', PORT), Handler) as httpd:
        print(f'Sirviendo {ROOT} en http://localhost:{PORT} (sin caché)', flush=True)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    main()

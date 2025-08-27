#!/usr/bin/env python3
"""
Simple HTTP server to serve the AI Evidence Verification GUI
"""
import http.server
import socketserver
import os
import webbrowser
from pathlib import Path

PORT = 3001
DIRECTORY = Path(__file__).parent

class CORSHTTPRequestHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(200)
        self.end_headers()

if __name__ == "__main__":
    os.chdir(DIRECTORY)
    
    with socketserver.TCPServer(("", PORT), CORSHTTPRequestHandler) as httpd:
        print(f"🌐 AI Evidence Verification GUI")
        print(f"📍 Serving at: http://localhost:{PORT}")
        print(f"📁 Directory: {DIRECTORY}")
        print(f"🚀 Opening browser...")
        
        # Open browser automatically
        webbrowser.open(f"http://localhost:{PORT}")
        
        print(f"\n✨ Ready! Your GUI is now available at http://localhost:{PORT}")
        print(f"Press Ctrl+C to stop the server")
        
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print(f"\n👋 Server stopped")

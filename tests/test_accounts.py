import os
import secrets
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from fastapi.testclient import TestClient


class PublicAccounts(unittest.TestCase):
    def test_existing_user_new_user_and_only_public_routes(self):
        with tempfile.TemporaryDirectory() as directory, patch.dict(os.environ, {
            'HUB_DB_PATH': str(Path(directory) / 'test.db'),
            'HUB_AUTH_SECRET': secrets.token_hex(32)
        }):
            from accounts.main import app
            from accounts.auth import hash_password
            from accounts import config
            with self.assertRaises(RuntimeError), TestClient(app):
                pass
            self.assertFalse(config.DB_PATH.exists())
            with patch.dict(os.environ, {'HUB_ALLOW_EMPTY':'1'}), TestClient(app) as c:
                db = sqlite3.connect(os.environ['HUB_DB_PATH'])
                password = secrets.token_hex(12)
                db.execute('INSERT INTO users VALUES(?,?,?,?,?,?)',
                           ('old','陶友',hash_password(password),'player',1,1))
                db.commit()
                db.close()
                for route in ['/mcp', '/api/rooms', '/api/tycoon/save', '/api/agent', '/docs']:
                    self.assertEqual(c.get(route).status_code,404)
                self.assertEqual(c.get('/api/auth/me').status_code,401)
                for name, route in [('old','login'),('newplayer','register')]:
                    body = {'username':name,'password':password}
                    response = c.post('/api/auth/'+route, json=body)
                    self.assertEqual(response.status_code,200)
                    self.assertNotIn('protected_room', response.json())
                    self.assertEqual(c.post('/api/auth/register',json=body).status_code,409)
                    token = response.json()['token']
                    info = c.get('/api/auth/me',headers={'Authorization':'Bearer '+token})
                    self.assertEqual(info.json()['username'],name)
                    self.assertEqual(info.json()['role'],'player')
                    self.assertEqual(info.headers['cache-control'],'no-store')
                    self.assertEqual(c.post('/api/auth/login',json=dict(body,password='bad')).status_code,401)


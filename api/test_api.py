import pytest
from fastapi.testclient import TestClient

import payloads
from main import app

c = TestClient(app)
PNG = b'\x89PNG\r\n\x1a\n'


def ok(path, **params):
    r = c.get(path, params=params)
    assert r.status_code == 200, r.text
    return r


def test_health():
    assert ok('/api/health').json() == {'status': 'ok'}


def test_docs():
    assert c.get('/api/docs').status_code == 200
    assert c.get('/api/redoc').status_code == 200
    schema = c.get('/api/openapi.json').json()
    assert '/api/qr/qr-platba' in schema['paths']


def test_svg_default_and_headers():
    r = ok('/api/qr', data='hello')
    assert r.headers['content-type'].startswith('image/svg+xml')
    assert r.headers['cache-control'] == 'public, max-age=86400'
    assert '<svg' in r.text and '#000' in r.text
    assert 'content-disposition' not in r.headers


def test_png_and_download():
    r = ok('/api/qr', data='hello', format='png', download='true')
    assert r.content.startswith(PNG)
    assert r.headers['content-disposition'] == 'attachment; filename="qr-text.png"'


def test_colors_and_transparent():
    r = ok('/api/qr', data='x', fg='f00', bg='transparent')
    assert 'stroke="red"' in r.text
    assert 'fill=' not in r.text
    assert '#123' in ok('/api/qr', data='x', bg='00ff00', fg='#112233').text


def test_cors():
    r = c.get('/api/health', headers={'Origin': 'https://example.org'})
    assert r.headers['access-control-allow-origin'] == '*'


def test_post_json():
    r = c.post('/api/qr', json={'data': 'hello', 'format': 'png'})
    assert r.status_code == 200 and r.content.startswith(PNG)


@pytest.mark.parametrize('params', [
    {'data': 'x', 'scale': 41},
    {'data': 'x', 'border': 21},
    {'data': 'x', 'ecc': 'Z'},
    {'data': 'x', 'format': 'gif'},
    {'data': 'x', 'fg': 'red'},
    {'data': 'x', 'bogus': '1'},
    {'data': ''},
    {},
])
def test_bad_params(params):
    assert c.get('/api/qr', params=params).status_code == 422


def test_too_much_data():
    r = c.get('/api/qr', params={'data': 'é' * 1500, 'ecc': 'H'})
    assert r.status_code == 422 and 'Too much data' in r.json()['detail']
    assert c.get('/api/qr', params={'data': 'a' * 2001}).status_code == 422


def test_output_size_cap():
    r = c.get('/api/qr', params={'data': 'a' * 1000, 'scale': 40})
    assert r.status_code == 422 and 'limit' in r.json()['detail']


def test_wifi():
    assert payloads.wifi('My;Net', 'p:w"d', 'WPA', True) == r'WIFI:T:WPA;S:My\;Net;P:p\:w\"d;H:true;;'
    assert payloads.wifi('Open', 'ignored', 'nopass', False) == 'WIFI:T:nopass;S:Open;;'
    assert ok('/api/qr/wifi', ssid='Home', password='x').status_code == 200
    assert c.get('/api/qr/wifi', params={'ssid': ''}).status_code == 422


def test_contact():
    t = payloads.contact('Jan', 'Novak', '', '', '+420123', 'a@b.cz', '', 'A, B')
    assert t == ('BEGIN:VCARD\nVERSION:3.0\nN:Novak;Jan;;;\nFN:Jan Novak\nTEL;TYPE=CELL:+420123\n'
                 'EMAIL:a@b.cz\nADR:;;A\\, B;;;;\nEND:VCARD')
    assert ok('/api/qr/contact', first='Jan').status_code == 200
    assert c.get('/api/qr/contact').status_code == 422


def test_email():
    assert payloads.email('a@b.cz', 'Hi there', 'a&b') == 'mailto:a@b.cz?subject=Hi%20there&body=a%26b'
    assert payloads.email('a@b.cz', '', '') == 'mailto:a@b.cz'
    assert ok('/api/qr/email', to='a@b.cz', subject='x').status_code == 200


def test_sms_tel():
    assert payloads.sms('+420 123 456', 'Hi') == 'SMSTO:+420123456:Hi'
    assert payloads.tel('+420 (123) 45-6') == 'tel:+420123456'
    assert ok('/api/qr/sms', to='123', body='x').status_code == 200
    assert ok('/api/qr/tel', number='123').status_code == 200
    assert c.get('/api/qr/tel', params={'number': '  '}).status_code == 422


def test_geo():
    assert payloads.geo(50.0755, -14.4378) == 'geo:50.0755,-14.4378'
    assert payloads.geo(50.0, 0.0) == 'geo:50,0'
    assert ok('/api/qr/geo', lat=50, lon=14).status_code == 200
    assert c.get('/api/qr/geo', params={'lat': 91, 'lon': 0}).status_code == 422


def test_iban_conversion():
    assert payloads.parse_account('19-2000145399/0800') == 'CZ6508000000192000145399'
    assert payloads.parse_account('CZ65 0800 0000 1920 0014 5399') == 'CZ6508000000192000145399'
    assert payloads.parse_account('DE89 3704 0044 0532 0130 00') == 'DE89370400440532013000'


@pytest.mark.parametrize('acc', ['', 'abc', '19-2000145398/0800', '2000145398/0800', 'CZ6608000000192000145399'])
def test_bad_accounts(acc):
    with pytest.raises(ValueError):
        payloads.parse_account(acc)


def test_amount():
    assert payloads.parse_amount('1 234,5') == '1234.50'
    assert payloads.parse_amount('') is None
    for bad in ('0', '-1', 'abc', '10000000'):
        with pytest.raises(ValueError):
            payloads.parse_amount(bad)


def test_qr_platba():
    from datetime import date
    t = payloads.qr_platba('19-2000145399/0800', '150,5', 'CZK', date(2026, 12, 31), '12 34', '', '', 'Platéb *x*', 'Jan Novák')
    assert t == 'SPD*1.0*ACC:CZ6508000000192000145399*AM:150.50*CC:CZK*DT:20261231*X-VS:1234*MSG:Plateb x*RN:Jan Novak'
    r = ok('/api/qr/qr-platba', account='19-2000145399/0800', amount='10', vs='1', due='2026-12-31')
    assert r.status_code == 200
    r = c.get('/api/qr/qr-platba', params={'account': '19-2000145398/0800'})
    assert r.status_code == 422 and 'mod-11' in r.json()['detail']
    assert c.get('/api/qr/qr-platba', params={'account': '1/0800', 'currency': 'XXX'}).status_code == 422


def test_sepa():
    t = payloads.sepa('CZ65 0800 0000 1920 0014 5399', '12.3', ' Jan ', 'gibaczpx', 'Hi')
    assert t == 'BCD\n002\n1\nSCT\nGIBACZPX\nJan\nCZ6508000000192000145399\nEUR12.30\n\n\nHi'
    assert payloads.sepa('CZ6508000000192000145399', '', 'Jan', '', '') == 'BCD\n002\n1\nSCT\n\nJan\nCZ6508000000192000145399'
    assert ok('/api/qr/sepa', account='CZ6508000000192000145399', name='Jan').status_code == 200
    assert c.get('/api/qr/sepa', params={'account': 'CZ6508000000192000145399'}).status_code == 422
    r = c.post('/api/qr/sepa', json={'account': 'CZ6508000000192000145399', 'name': 'Jan', 'format': 'png'})
    assert r.content.startswith(PNG)


def test_caption_png_grows_image():
    plain = ok('/api/qr', data='hello', format='png').content
    capt = ok('/api/qr', data='hello', format='png', caption='Claude - Štěpán - 90Kč').content
    assert capt[:8] == PNG
    w0, h0 = int.from_bytes(plain[16:20]), int.from_bytes(plain[20:24])
    w1, h1 = int.from_bytes(capt[16:20]), int.from_bytes(capt[20:24])
    assert w0 == h0 == w1 and h1 > h0


@pytest.mark.parametrize('pos', ['top', 'bottom'])
def test_caption_svg(pos):
    r = ok('/api/qr', data='hello', caption='Kč', caption_pos=pos)
    assert b'viewBox' in r.content and r.content.count(b'<path') == 2


def test_caption_bad_chars_and_limit():
    assert c.get('/api/qr', params={'data': 'x', 'caption': '日本'}).status_code == 422
    assert c.get('/api/qr', params={'data': 'x', 'caption': 'y' * 101}).status_code == 422


@pytest.mark.parametrize('fmt', ['png', 'svg'])
@pytest.mark.parametrize('caption', ['', 'Kč'])
def test_rounded(fmt, caption):
    r = ok('/api/qr', data='hello', style='rounded', format=fmt, caption=caption, bg='transparent')
    assert r.content[:8] == PNG if fmt == 'png' else b'evenodd' in r.content

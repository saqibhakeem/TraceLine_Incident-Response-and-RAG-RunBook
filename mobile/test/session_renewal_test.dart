import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:traceline_mobile/services/api_client.dart';

http.Response _json(Object body, [int status = 200]) => http.Response(jsonEncode(body), status);

void main() {
  test('an expired token is renewed once and both requests succeed', () async {
    var renewals = 0;
    final saved = <AuthResult>[];
    final api = ApiClient(
      baseUrl: 'http://test',
      httpClient: MockClient((request) async {
        if (request.url.path == '/auth/refresh') {
          renewals++;
          expect(jsonDecode(request.body)['refresh_token'], 'r1');
          return _json({
            'access_token': 'new',
            'refresh_token': 'r2',
            'user': {'id': '1', 'email': 'a@b.dev'},
          });
        }
        return request.headers['Authorization'] == 'Bearer new' ? _json([]) : _json({'detail': 'expired'}, 401);
      }),
    )
      ..setToken('old', refreshToken: 'r1')
      ..onSessionRenewed = (session) async => saved.add(session);

    await Future.wait([api.getServices(), api.getIncidents()]);

    expect(renewals, 1);
    expect(saved.single.refreshToken, 'r2');
  });

  test('a refused refresh token ends with a 401', () async {
    final api = ApiClient(
      baseUrl: 'http://test',
      httpClient: MockClient((_) async => _json({'detail': 'ended'}, 401)),
    )..setToken('old', refreshToken: 'r1');

    await expectLater(api.getServices(), throwsA(isA<ApiException>().having((e) => e.statusCode, 'statusCode', 401)));
  });

  test('a wrong password does not try to renew', () async {
    final paths = <String>[];
    final api = ApiClient(
      baseUrl: 'http://test',
      httpClient: MockClient((request) async {
        paths.add(request.url.path);
        return _json({'detail': 'Invalid email or password'}, 401);
      }),
    )..setToken('old', refreshToken: 'r1');

    await expectLater(api.signIn('a@b.dev', 'wrong'), throwsA(isA<ApiException>()));
    expect(paths, ['/auth/signin']);
  });
}

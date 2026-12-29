import 'dart:async';
import 'dart:convert';
import 'package:http/http.dart' as http;
import '../models/models.dart';

class ApiException implements Exception {
  final int statusCode;
  final String message;

  const ApiException(this.statusCode, this.message);

  @override
  String toString() => message;
}

class AuthResult {
  final String accessToken;
  final String email;
  final String? refreshToken;

  const AuthResult({required this.accessToken, required this.email, this.refreshToken});

  factory AuthResult.fromJson(Map<String, dynamic> data, {required String fallbackEmail}) {
    final user = (data['user'] as Map<String, dynamic>?) ?? const {};
    final email = user['email']?.toString() ?? '';
    return AuthResult(
      accessToken: data['access_token'].toString(),
      email: email.isEmpty ? fallbackEmail : email,
      refreshToken: data['refresh_token']?.toString(),
    );
  }
}

class ApiClient {
  static const String _envBaseUrl = String.fromEnvironment('API_BASE_URL');
  static const String _prodBaseUrl =
      'https://traceline-incident-response-and-rag.onrender.com/api/v1';
  static const Duration _requestTimeout = Duration(seconds: 65);
  static const Duration _streamSilence = Duration(seconds: 90);
  static const String _offlineMessage = 'Could not reach the server. Check your connection and try again.';
  static const String _droppedMessage =
      'The connection dropped before the result arrived. The incident may still have been saved, '
      'so check Incidents before you run it again.';

  final http.Client _http;
  String? _token;
  String? _refreshToken;
  Future<bool>? _renewing;
  final String _baseUrl;

  /// Called with the new session, so that it can be saved.
  Future<void> Function(AuthResult session)? onSessionRenewed;

  /// Called when the session is over and the person must sign in again.
  void Function()? onSessionEnded;

  /// Renews a Google session. Those are kept by supabase_flutter, not by the API.
  Future<AuthResult?> Function()? renewExternalSession;

  ApiClient({http.Client? httpClient, String? baseUrl})
      : _http = httpClient ?? http.Client(),
        _baseUrl = (baseUrl ?? _defaultBaseUrl()).trim().replaceAll(RegExp(r'/+$'), '');

  static String _defaultBaseUrl() {
    if (_envBaseUrl.isNotEmpty) return _envBaseUrl;
    return _prodBaseUrl;
  }

  String get baseUrl => _baseUrl;

  void setToken(String? token, {String? refreshToken}) {
    _token = token;
    _refreshToken = refreshToken;
  }

  /// Returns true when there is a new token to try again with.
  Future<bool> _renew(String? rejected) async {
    if (_token != rejected) return _token != null;
    // Several requests can fail together, but a refresh token works only once
    final renewed = await (_renewing ??= _requestNewSession().whenComplete(() => _renewing = null));
    if (!renewed) onSessionEnded?.call();
    return renewed;
  }

  Future<bool> _requestNewSession() async {
    AuthResult? session;
    final refreshToken = _refreshToken;
    if (refreshToken != null && refreshToken.isNotEmpty) {
      final res = await _http
          .post(
            Uri.parse('$_baseUrl/auth/refresh'),
            headers: _headers(auth: false),
            body: jsonEncode({'refresh_token': refreshToken}),
          )
          .timeout(_requestTimeout);
      if (res.statusCode == 401) return false;
      session = AuthResult.fromJson(_decodeResponse(res) as Map<String, dynamic>, fallbackEmail: '');
    } else {
      session = await renewExternalSession?.call();
    }
    if (session == null) return false;
    setToken(session.accessToken, refreshToken: session.refreshToken);
    await onSessionRenewed?.call(session);
    return true;
  }

  Map<String, String> _headers({bool auth = true}) {
    final headers = <String, String>{
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    };
    if (auth && _token != null && _token!.isNotEmpty) {
      headers['Authorization'] = 'Bearer $_token';
    }
    return headers;
  }

  Future<dynamic> _request(Future<http.Response> Function() sendFn, {bool auth = true}) async {
    try {
      final sentWith = _token;
      var res = await sendFn().timeout(_requestTimeout);
      if (res.statusCode == 401 && auth && await _renew(sentWith)) {
        res = await sendFn().timeout(_requestTimeout);
      }
      return _decodeResponse(res);
    } on TimeoutException {
      throw const ApiException(
        408,
        'The server took too long to answer. Try again.',
      );
    } on http.ClientException {
      throw const ApiException(0, _offlineMessage);
    }
  }

  dynamic _decodeResponse(http.Response res) {
    dynamic body;
    if (res.body.isNotEmpty) {
      try {
        body = jsonDecode(res.body);
      } catch (_) {
        body = res.body;
      }
    }
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return body;
    }
    final detail = body is Map<String, dynamic> && body['detail'] != null
        ? body['detail'].toString()
        : 'Request failed (${res.statusCode})';
    throw ApiException(res.statusCode, detail);
  }

  Future<AuthResult> signIn(String email, String password) async {
    final data = await _request(
      () => _http.post(
        Uri.parse('$_baseUrl/auth/signin'),
        headers: _headers(auth: false),
        body: jsonEncode({'email': email.trim().toLowerCase(), 'password': password}),
      ),
      auth: false,
    ) as Map<String, dynamic>;
    return AuthResult.fromJson(data, fallbackEmail: email);
  }

  Future<AuthResult> signUp(String email, String password) async {
    final data = await _request(
      () => _http.post(
        Uri.parse('$_baseUrl/auth/signup'),
        headers: _headers(auth: false),
        body: jsonEncode({'email': email.trim().toLowerCase(), 'password': password}),
      ),
      auth: false,
    ) as Map<String, dynamic>;
    return AuthResult.fromJson(data, fallbackEmail: email);
  }

  Future<TeamInfo> getMyTeam() async {
    final data = await _request(
      () => _http.get(
        Uri.parse('$_baseUrl/teams/me'),
        headers: _headers(),
      ),
    ) as Map<String, dynamic>;
    return TeamInfo.fromJson(data);
  }

  Future<List<TeamMember>> getTeamMembers() async {
    final data = await _request(
      () => _http.get(
        Uri.parse('$_baseUrl/teams/me/members'),
        headers: _headers(),
      ),
    ) as List<dynamic>;
    return data
        .whereType<Map<String, dynamic>>()
        .map(TeamMember.fromJson)
        .toList();
  }

  Future<void> createTeam(String name) async {
    await _request(
      () => _http.post(
        Uri.parse('$_baseUrl/teams'),
        headers: _headers(),
        body: jsonEncode({'name': name.trim()}),
      ),
    );
  }

  Future<void> joinTeam(String inviteCode) async {
    await _request(
      () => _http.post(
        Uri.parse('$_baseUrl/teams/join'),
        headers: _headers(),
        body: jsonEncode({'invite_code': inviteCode.trim().toUpperCase()}),
      ),
    );
  }

  Future<List<ServiceModel>> getServices() async {
    final data = await _request(
      () => _http.get(
        Uri.parse('$_baseUrl/services'),
        headers: _headers(),
      ),
    ) as List<dynamic>;
    return data
        .whereType<Map<String, dynamic>>()
        .map(ServiceModel.fromJson)
        .toList();
  }

  Future<List<IncidentSummary>> getIncidents({String? status}) async {
    final query = (status != null && status != 'ALL') ? '?status=$status' : '';
    final data = await _request(
      () => _http.get(
        Uri.parse('$_baseUrl/incidents$query'),
        headers: _headers(),
      ),
    ) as List<dynamic>;
    return data
        .whereType<Map<String, dynamic>>()
        .map(IncidentSummary.fromJson)
        .toList();
  }

  Future<IncidentDetail> getIncidentDetail(String incidentId) async {
    final data = await _request(
      () => _http.get(
        Uri.parse('$_baseUrl/incidents/$incidentId'),
        headers: _headers(),
      ),
    ) as Map<String, dynamic>;
    return IncidentDetail.fromJson(data);
  }

  Future<List<DocumentItem>> getDocuments() async {
    final data = await _request(
      () => _http.get(Uri.parse('$_baseUrl/documents'), headers: _headers()),
    ) as List<dynamic>;
    return data.whereType<Map<String, dynamic>>().map(DocumentItem.fromJson).toList();
  }

  Future<List<DocumentChunk>> getDocumentChunks(String documentId) async {
    final data = await _request(
      () => _http.get(Uri.parse('$_baseUrl/documents/$documentId/chunks'), headers: _headers()),
    ) as List<dynamic>;
    return data.whereType<Map<String, dynamic>>().map(DocumentChunk.fromJson).toList();
  }

  /// Runs triage and reports each finished agent, so the screen can show real progress.
  Future<TriageResponse> triageIncident({
    required String rawLog,
    String? serviceId,
    void Function(String agent)? onAgent,
  }) async {
    Future<http.StreamedResponse> send() {
      final request = http.Request('POST', Uri.parse('$_baseUrl/incidents/triage/stream'))
        ..headers.addAll(_headers())
        ..body = jsonEncode({
          'raw_log': rawLog,
          if (serviceId != null && serviceId.isNotEmpty) 'service_id': serviceId,
        });
      return _http.send(request).timeout(_requestTimeout);
    }

    var receiving = false;
    try {
      final sentWith = _token;
      var response = await send();
      if (response.statusCode == 401 && await _renew(sentWith)) response = await send();
      if (response.statusCode != 200) {
        _decodeResponse(await http.Response.fromStream(response));
      }

      // The server sends a sign of life every 15 seconds, so a long silence means the connection is gone
      final lines =
          response.stream.timeout(_streamSilence).transform(utf8.decoder).transform(const LineSplitter());
      await for (final line in lines) {
        receiving = true;
        if (!line.startsWith('data: ')) continue;
        final event = jsonDecode(line.substring(6)) as Map<String, dynamic>;
        switch (event['type']) {
          case 'trace':
            onAgent?.call((event['trace'] as Map<String, dynamic>?)?['agent']?.toString() ?? '');
          case 'result':
            return TriageResponse.fromJson(event['data'] as Map<String, dynamic>);
          case 'error':
            throw ApiException(503, event['detail']?.toString() ?? 'Triage failed. Try again.');
        }
      }
      throw const ApiException(0, _droppedMessage);
    } on TimeoutException {
      throw ApiException(408, receiving ? _droppedMessage : 'The server took too long to answer. Try again.');
    } on http.ClientException {
      throw ApiException(0, receiving ? _droppedMessage : _offlineMessage);
    }
  }

  Future<IncidentEvent> postIncidentEvent({
    required String incidentId,
    required String note,
  }) async {
    final data = await _request(
      () => _http.post(
        Uri.parse('$_baseUrl/incidents/$incidentId/events'),
        headers: _headers(),
        body: jsonEncode({'note': note.trim()}),
      ),
    ) as Map<String, dynamic>;
    return IncidentEvent.fromJson(data);
  }

  Future<ResolveResponse> resolveIncident({
    required String incidentId,
    required String rootCause,
    required String resolutionSteps,
  }) async {
    final data = await _request(
      () => _http.post(
        Uri.parse('$_baseUrl/incidents/$incidentId/resolve'),
        headers: _headers(),
        body: jsonEncode({
          'root_cause': rootCause.trim(),
          'resolution_steps': resolutionSteps.trim(),
        }),
      ),
    ) as Map<String, dynamic>;
    return ResolveResponse.fromJson(data);
  }
}

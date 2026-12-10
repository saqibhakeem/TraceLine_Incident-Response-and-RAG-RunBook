import 'dart:async';
import 'dart:convert';
import 'package:flutter/foundation.dart';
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

  const AuthResult({required this.accessToken, required this.email});
}

class ApiClient {
  static const String _envBaseUrl = String.fromEnvironment('API_BASE_URL');
  static const Duration _requestTimeout = Duration(seconds: 65);

  final http.Client _http;
  String? _token;
  String _baseUrl;

  ApiClient({http.Client? httpClient, String? baseUrl})
      : _http = httpClient ?? http.Client(),
        _baseUrl = baseUrl ?? _defaultBaseUrl();

  static String _defaultBaseUrl() {
    if (_envBaseUrl.isNotEmpty) return _envBaseUrl;
    if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
      return 'http://10.0.2.2:8000/api/v1';
    }
    return 'http://localhost:8000/api/v1';
  }

  String get baseUrl => _baseUrl;

  void setBaseUrl(String url) {
    final trimmed = url.trim().replaceAll(RegExp(r'/+$'), '');
    if (trimmed.isNotEmpty) {
      _baseUrl = trimmed;
    }
  }

  void setToken(String? token) {
    _token = token;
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

  Future<dynamic> _request(Future<http.Response> Function() sendFn) async {
    try {
      final res = await sendFn().timeout(_requestTimeout);
      return _decodeResponse(res);
    } on TimeoutException {
      throw const ApiException(
        408,
        'Request timed out while waking the server. Please retry.',
      );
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
    ) as Map<String, dynamic>;
    final user = (data['user'] as Map<String, dynamic>?) ?? const {};
    return AuthResult(
      accessToken: data['access_token'].toString(),
      email: user['email']?.toString() ?? email,
    );
  }

  Future<AuthResult> signUp(String email, String password) async {
    final data = await _request(
      () => _http.post(
        Uri.parse('$_baseUrl/auth/signup'),
        headers: _headers(auth: false),
        body: jsonEncode({'email': email.trim().toLowerCase(), 'password': password}),
      ),
    ) as Map<String, dynamic>;
    final user = (data['user'] as Map<String, dynamic>?) ?? const {};
    return AuthResult(
      accessToken: data['access_token'].toString(),
      email: user['email']?.toString() ?? email,
    );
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

  Future<TriageResponse> triageIncident({
    required String rawLog,
    String? serviceId,
  }) async {
    final payload = <String, dynamic>{'raw_log': rawLog};
    if (serviceId != null && serviceId.isNotEmpty) {
      payload['service_id'] = serviceId;
    }
    final data = await _request(
      () => _http.post(
        Uri.parse('$_baseUrl/incidents/triage'),
        headers: _headers(),
        body: jsonEncode(payload),
      ),
    ) as Map<String, dynamic>;
    return TriageResponse.fromJson(data);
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

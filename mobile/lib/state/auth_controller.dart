import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../models/models.dart';
import '../services/api_client.dart';

class AuthController extends ChangeNotifier {
  static const _tokenKey = 'traceline_token';
  static const _emailKey = 'traceline_user_email';

  static const _supabaseUrl = String.fromEnvironment('SUPABASE_URL');
  static const _supabaseAnonKey = String.fromEnvironment('SUPABASE_ANON_KEY');

  final ApiClient api;
  StreamSubscription<AuthState>? _authSub;

  String? _token;
  String? _userEmail;
  TeamInfo? _activeTeam;
  bool _needsTeam = false;
  bool _initializing = true;
  bool _oauthPending = false;
  String? _authError;

  List<ServiceModel> _services = [];
  List<IncidentSummary> _incidents = [];
  List<TeamMember> _members = [];
  bool _incidentsLoading = false;
  bool _hasLoadedIncidents = false;

  AuthController({ApiClient? apiClient}) : api = apiClient ?? ApiClient();

  bool get isSupabaseConfigured =>
      _supabaseUrl.isNotEmpty && _supabaseAnonKey.isNotEmpty;
  bool get isAuthenticated => _token != null && _token!.isNotEmpty;
  bool get initializing => _initializing;
  bool get oauthPending => _oauthPending;
  String? get authError => _authError;
  bool get needsTeam => _needsTeam;
  String? get userEmail => _userEmail;
  TeamInfo? get activeTeam => _activeTeam;
  List<ServiceModel> get services => _services;
  List<IncidentSummary> get incidents => _incidents;
  List<TeamMember> get members => _members;
  bool get incidentsLoading => _incidentsLoading;
  bool get hasLoadedIncidents => _hasLoadedIncidents;

  Future<void> init() async {
    try {
      final prefs = await SharedPreferences.getInstance();

      if (isSupabaseConfigured) {
        _authSub = Supabase.instance.client.auth.onAuthStateChange.listen(
          (authState) async {
            final session = authState.session;
            if ((authState.event == AuthChangeEvent.signedIn ||
                    authState.event == AuthChangeEvent.tokenRefreshed ||
                    authState.event == AuthChangeEvent.initialSession) &&
                session != null) {
              _oauthPending = true;
              _authError = null;
              notifyListeners();
              try {
                await _saveSession(
                  AuthResult(
                    accessToken: session.accessToken,
                    email: session.user.email ?? '',
                  ),
                );
                await refreshTeam();
              } catch (e) {
                _authError = e.toString();
              } finally {
                _oauthPending = false;
                notifyListeners();
              }
            }
          },
        );
      }

      _token = prefs.getString(_tokenKey);
      _userEmail = prefs.getString(_emailKey);

      if ((_token == null || _token!.isEmpty) && isSupabaseConfigured) {
        final session = Supabase.instance.client.auth.currentSession;
        if (session != null) {
          await _saveSession(
            AuthResult(
              accessToken: session.accessToken,
              email: session.user.email ?? '',
            ),
          );
        }
      }

      api.setToken(_token);

      if (_token != null && _token!.isNotEmpty) {
        try {
          await refreshTeam();
        } catch (e) {
          _authError = e.toString();
        }
      }
    } finally {
      _initializing = false;
      notifyListeners();
    }
  }

  @override
  void dispose() {
    _authSub?.cancel();
    super.dispose();
  }

  Future<void> _saveSession(AuthResult result) async {
    _token = result.accessToken;
    _userEmail = result.email;
    api.setToken(_token);

    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_tokenKey, result.accessToken);
    await prefs.setString(_emailKey, result.email);
  }

  Future<void> signIn(String email, String password) async {
    final result = await api.signIn(email, password);
    await _saveSession(result);
    await refreshTeam();
  }

  Future<void> signUp(String email, String password) async {
    final result = await api.signUp(email, password);
    await _saveSession(result);
    await refreshTeam();
  }

  Future<void> signInWithGoogle() async {
    if (!isSupabaseConfigured) {
      throw const ApiException(
        400,
        'Google sign-in is not configured in this build. Pass SUPABASE_URL and SUPABASE_ANON_KEY via --dart-define.',
      );
    }
    _authError = null;
    notifyListeners();
    await Supabase.instance.client.auth.signInWithOAuth(
      OAuthProvider.google,
      redirectTo: 'io.supabase.traceline://login-callback/',
      authScreenLaunchMode: LaunchMode.externalApplication,
    );
  }

  Future<void> createTeam(String name) async {
    await api.createTeam(name);
    await refreshTeam();
  }

  Future<void> joinTeam(String inviteCode) async {
    await api.joinTeam(inviteCode);
    await refreshTeam();
  }

  Future<void> refreshTeam() async {
    try {
      _activeTeam = await api.getMyTeam();
      _needsTeam = false;
      notifyListeners();
      await Future.wait([
        refreshServices(),
        refreshIncidents(force: true),
        refreshMembers(),
      ]);
    } on ApiException catch (e) {
      if (e.statusCode == 403) {
        _activeTeam = null;
        _needsTeam = true;
        notifyListeners();
      } else {
        rethrow;
      }
    }
  }

  Future<void> refreshServices() async {
    if (_activeTeam == null) return;
    try {
      _services = await api.getServices();
      notifyListeners();
    } catch (_) {}
  }

  Future<void> refreshMembers() async {
    if (_activeTeam == null) return;
    try {
      _members = await api.getTeamMembers();
      notifyListeners();
    } catch (_) {}
  }

  Future<void> refreshIncidents({bool force = false}) async {
    if (_activeTeam == null) return;
    if (_hasLoadedIncidents && !force) return;

    if (!_hasLoadedIncidents) {
      _incidentsLoading = true;
      notifyListeners();
    }
    try {
      _incidents = await api.getIncidents();
      _hasLoadedIncidents = true;
    } finally {
      _incidentsLoading = false;
      notifyListeners();
    }
  }

  Future<void> refreshTeamStats() async {
    if (_activeTeam == null) return;
    try {
      _activeTeam = await api.getMyTeam();
      notifyListeners();
    } catch (_) {}
  }

  Future<void> signOut() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_tokenKey);
    await prefs.remove(_emailKey);
    if (isSupabaseConfigured) {
      try {
        await Supabase.instance.client.auth.signOut();
      } catch (_) {}
    }
    _token = null;
    _userEmail = null;
    _activeTeam = null;
    _needsTeam = false;
    _services = [];
    _incidents = [];
    _members = [];
    _hasLoadedIncidents = false;
    api.setToken(null);
    notifyListeners();
  }
}

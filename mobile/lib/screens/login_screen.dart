import 'package:flutter/material.dart';
import '../state/auth_controller.dart';
import '../theme/app_theme.dart';

class LoginScreen extends StatefulWidget {
  final AuthController controller;

  const LoginScreen({super.key, required this.controller});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _formKey = GlobalKey<FormState>();
  final _emailCtrl = TextEditingController();
  final _passwordCtrl = TextEditingController();
  final _teamNameCtrl = TextEditingController();
  final _inviteCodeCtrl = TextEditingController();
  late final TextEditingController _apiUrlCtrl;

  bool _isSignUp = false;
  bool _isJoinTeam = false;
  bool _showServerConfig = false;
  bool _loading = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _apiUrlCtrl = TextEditingController(text: widget.controller.apiBaseUrl);
  }

  @override
  void dispose() {
    _emailCtrl.dispose();
    _passwordCtrl.dispose();
    _teamNameCtrl.dispose();
    _inviteCodeCtrl.dispose();
    _apiUrlCtrl.dispose();
    super.dispose();
  }

  Future<void> _submitAuth() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      if (_showServerConfig) {
        await widget.controller.updateApiBaseUrl(_apiUrlCtrl.text);
      }
      if (_isSignUp) {
        await widget.controller.signUp(_emailCtrl.text, _passwordCtrl.text);
      } else {
        await widget.controller.signIn(_emailCtrl.text, _passwordCtrl.text);
      }
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _submitGoogle() async {
    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      if (_showServerConfig) {
        await widget.controller.updateApiBaseUrl(_apiUrlCtrl.text);
      }
      await widget.controller.signInWithGoogle();
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _submitTeam() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      if (_isJoinTeam) {
        await widget.controller.joinTeam(_inviteCodeCtrl.text);
      } else {
        await widget.controller.createTeam(_teamNameCtrl.text);
      }
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final needsTeam = widget.controller.isAuthenticated && widget.controller.needsTeam;

    return Scaffold(
      backgroundColor: AppColors.canvas,
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(20),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 400),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Container(
                    decoration: BoxDecoration(
                      color: AppColors.surface,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: AppColors.border),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Container(
                          padding: const EdgeInsets.fromLTRB(24, 28, 24, 20),
                          decoration: const BoxDecoration(
                            border: Border(
                              bottom: BorderSide(color: AppColors.border),
                            ),
                          ),
                          child: Column(
                            children: [
                              Container(
                                width: 42,
                                height: 42,
                                decoration: BoxDecoration(
                                  color: AppColors.obsidian,
                                  borderRadius: BorderRadius.circular(10),
                                ),
                                child: const Icon(
                                  Icons.terminal,
                                  color: Colors.white,
                                  size: 20,
                                ),
                              ),
                              const SizedBox(height: 12),
                              const Text(
                                'TraceLine',
                                style: TextStyle(
                                  fontSize: 18,
                                  fontWeight: FontWeight.w600,
                                  letterSpacing: -0.3,
                                  color: AppColors.inkPrimary,
                                ),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                needsTeam
                                    ? 'Step 2: Create or join a team workspace'
                                    : 'Incident response and grounded runbook triage',
                                textAlign: TextAlign.center,
                                style: const TextStyle(
                                  fontSize: 12,
                                  color: AppColors.inkMuted,
                                ),
                              ),
                            ],
                          ),
                        ),
                        if (_error != null)
                          Container(
                            margin: const EdgeInsets.fromLTRB(20, 16, 20, 0),
                            padding: const EdgeInsets.all(12),
                            decoration: BoxDecoration(
                              color: AppColors.sev1Bg,
                              borderRadius: BorderRadius.circular(8),
                              border: Border.all(color: AppColors.sev1Border),
                            ),
                            child: Text(
                              _error!,
                              style: const TextStyle(
                                fontSize: 12,
                                color: AppColors.sev1Text,
                              ),
                            ),
                          ),
                        Padding(
                          padding: const EdgeInsets.all(20),
                          child: needsTeam
                              ? _buildTeamForm()
                              : _buildAuthForm(),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 14),
                  TextButton.icon(
                    onPressed: () {
                      setState(() => _showServerConfig = !_showServerConfig);
                    },
                    icon: const Icon(
                      Icons.dns_outlined,
                      size: 14,
                      color: AppColors.inkMuted,
                    ),
                    label: Text(
                      _showServerConfig ? 'Hide API Server URL' : 'Configure API Server URL',
                      style: const TextStyle(
                        fontSize: 12,
                        color: AppColors.inkMuted,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildSegment({
    required String leftLabel,
    required String rightLabel,
    required bool isRightSelected,
    required ValueChanged<bool> onChanged,
  }) {
    return Container(
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(
        color: AppColors.mutedSurface,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: AppColors.border),
      ),
      child: Row(
        children: [
          Expanded(
            child: GestureDetector(
              onTap: () => onChanged(false),
              child: Container(
                padding: const EdgeInsets.symmetric(vertical: 8),
                decoration: BoxDecoration(
                  color: !isRightSelected ? AppColors.surface : Colors.transparent,
                  borderRadius: BorderRadius.circular(6),
                ),
                alignment: Alignment.center,
                child: Text(
                  leftLabel,
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: !isRightSelected ? FontWeight.w600 : FontWeight.w500,
                    color: !isRightSelected ? AppColors.inkPrimary : AppColors.inkMuted,
                  ),
                ),
              ),
            ),
          ),
          Expanded(
            child: GestureDetector(
              onTap: () => onChanged(true),
              child: Container(
                padding: const EdgeInsets.symmetric(vertical: 8),
                decoration: BoxDecoration(
                  color: isRightSelected ? AppColors.surface : Colors.transparent,
                  borderRadius: BorderRadius.circular(6),
                ),
                alignment: Alignment.center,
                child: Text(
                  rightLabel,
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: isRightSelected ? FontWeight.w600 : FontWeight.w500,
                    color: isRightSelected ? AppColors.inkPrimary : AppColors.inkMuted,
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildAuthForm() {
    return Form(
      key: _formKey,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _buildSegment(
            leftLabel: 'Sign In',
            rightLabel: 'Sign Up',
            isRightSelected: _isSignUp,
            onChanged: (v) => setState(() {
              _isSignUp = v;
              _error = null;
            }),
          ),
          const SizedBox(height: 16),
          OutlinedButton.icon(
            onPressed: _loading ? null : _submitGoogle,
            icon: const Icon(
              Icons.g_mobiledata,
              size: 22,
              color: AppColors.inkPrimary,
            ),
            label: const Text('Continue with Google'),
          ),
          const SizedBox(height: 14),
          const Row(
            children: [
              Expanded(child: Divider(color: AppColors.border, height: 1)),
              Padding(
                padding: EdgeInsets.symmetric(horizontal: 10),
                child: Text(
                  'or continue with email',
                  style: TextStyle(fontSize: 11, color: AppColors.inkMuted),
                ),
              ),
              Expanded(child: Divider(color: AppColors.border, height: 1)),
            ],
          ),
          const SizedBox(height: 14),
          if (_showServerConfig) ...[
            const Text(
              'FastAPI Base URL',
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w500,
                color: AppColors.inkPrimary,
              ),
            ),
            const SizedBox(height: 6),
            TextFormField(
              controller: _apiUrlCtrl,
              style: AppTheme.mono(fontSize: 12),
              decoration: const InputDecoration(
                hintText: 'http://192.168.1.10:8000/api/v1',
              ),
            ),
            const SizedBox(height: 14),
          ],
          const Text(
            'Work Email',
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w500,
              color: AppColors.inkPrimary,
            ),
          ),
          const SizedBox(height: 6),
          TextFormField(
            controller: _emailCtrl,
            keyboardType: TextInputType.emailAddress,
            decoration: const InputDecoration(hintText: 'oncall@company.dev'),
            validator: (v) {
              if (v == null || !v.contains('@')) return 'Enter a valid email';
              return null;
            },
          ),
          const SizedBox(height: 14),
          const Text(
            'Password',
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w500,
              color: AppColors.inkPrimary,
            ),
          ),
          const SizedBox(height: 6),
          TextFormField(
            controller: _passwordCtrl,
            obscureText: true,
            decoration: const InputDecoration(hintText: '6+ characters'),
            validator: (v) {
              if (v == null || v.length < 6) return 'Minimum 6 characters';
              return null;
            },
          ),
          const SizedBox(height: 18),
          ElevatedButton(
            onPressed: _loading ? null : _submitAuth,
            child: _loading
                ? const SizedBox(
                    height: 16,
                    width: 16,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      color: Colors.white,
                    ),
                  )
                : Text(_isSignUp ? 'Create Account' : 'Sign In'),
          ),
        ],
      ),
    );
  }

  Widget _buildTeamForm() {
    return Form(
      key: _formKey,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _buildSegment(
            leftLabel: 'Create Team',
            rightLabel: 'Join Team',
            isRightSelected: _isJoinTeam,
            onChanged: (v) => setState(() {
              _isJoinTeam = v;
              _error = null;
            }),
          ),
          const SizedBox(height: 16),
          if (_isJoinTeam) ...[
            const Text(
              'Workspace Invite Code',
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w500,
                color: AppColors.inkPrimary,
              ),
            ),
            const SizedBox(height: 6),
            TextFormField(
              controller: _inviteCodeCtrl,
              textCapitalization: TextCapitalization.characters,
              style: AppTheme.mono(fontSize: 13),
              decoration: const InputDecoration(hintText: 'e.g. PAY-8492'),
              validator: (v) {
                if (v == null || v.trim().isEmpty) return 'Invite code required';
                return null;
              },
            ),
          ] else ...[
            const Text(
              'Team Workspace Name',
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w500,
                color: AppColors.inkPrimary,
              ),
            ),
            const SizedBox(height: 6),
            TextFormField(
              controller: _teamNameCtrl,
              decoration: const InputDecoration(hintText: 'e.g. Core Payments SRE'),
              validator: (v) {
                if (v == null || v.trim().isEmpty) return 'Team name required';
                return null;
              },
            ),
          ],
          const SizedBox(height: 18),
          ElevatedButton(
            onPressed: _loading ? null : _submitTeam,
            child: _loading
                ? const SizedBox(
                    height: 16,
                    width: 16,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      color: Colors.white,
                    ),
                  )
                : Text(_isJoinTeam ? 'Join Team Workspace' : 'Create Team Workspace'),
          ),
          const SizedBox(height: 10),
          TextButton(
            onPressed: _loading ? null : () => widget.controller.signOut(),
            child: const Text(
              'Sign Out',
              style: TextStyle(fontSize: 12, color: AppColors.inkMuted),
            ),
          ),
        ],
      ),
    );
  }
}

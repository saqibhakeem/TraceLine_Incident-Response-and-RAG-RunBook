import 'package:flutter/material.dart';
import '../state/auth_controller.dart';
import '../theme/app_theme.dart';
import '../widgets/shared_widgets.dart';

class LoginScreen extends StatefulWidget {
  final AuthController controller;

  const LoginScreen({super.key, required this.controller});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _form = GlobalKey<FormState>();
  final _email = TextEditingController();
  final _password = TextEditingController();
  final _teamName = TextEditingController();
  final _inviteCode = TextEditingController();

  bool _isNew = false;
  bool _joining = false;
  bool _hidePassword = true;
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    _teamName.dispose();
    _inviteCode.dispose();
    super.dispose();
  }

  Future<void> _do(Future<void> Function() task) async {
    FocusScope.of(context).unfocus();
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await task();
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _submitAuth() {
    if (!_form.currentState!.validate()) return;
    final controller = widget.controller;
    _do(() => _isNew
        ? controller.signUp(_email.text, _password.text)
        : controller.signIn(_email.text, _password.text));
  }

  void _submitTeam() {
    if (!_form.currentState!.validate()) return;
    final controller = widget.controller;
    _do(() => _joining ? controller.joinTeam(_inviteCode.text) : controller.createTeam(_teamName.text));
  }

  @override
  Widget build(BuildContext context) {
    final controller = widget.controller;
    final choosingTeam = controller.isAuthenticated && controller.needsTeam;
    final error = _error ?? controller.authError;

    return Scaffold(
      backgroundColor: context.colors.surface,
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 32),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Form(
                key: _form,
                child: AutofillGroup(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        children: [
                          const Logo(),
                          const SizedBox(width: 10),
                          Text('TraceLine', style: context.strong.copyWith(fontSize: 16, fontWeight: FontWeight.w600)),
                        ],
                      ),
                      const SizedBox(height: 32),
                      Text(
                        choosingTeam ? 'Set up your team' : 'Fix the outage with the runbook you already wrote',
                        style: context.pageTitle,
                      ),
                      const SizedBox(height: 8),
                      Text(
                        choosingTeam
                            ? 'Runbooks and incidents belong to a team. Start one, or join with a code.'
                            : 'Paste an error log. Get the steps, each with its source.',
                        style: context.soft,
                      ),
                      const SizedBox(height: 24),
                      if (error != null) ...[ErrorNote(error), const SizedBox(height: 20)],
                      if (controller.oauthPending)
                        const Padding(
                          padding: EdgeInsets.symmetric(vertical: 32),
                          child: Column(children: [Spinner(size: 22), WaitHint()]),
                        )
                      else
                        ...choosingTeam ? _teamFields(context) : _authFields(context),
                      if (_busy) const WaitHint(),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  List<Widget> _label(BuildContext context, String text) => [
        Text(text, style: context.strong.copyWith(fontSize: 14)),
        const SizedBox(height: 6),
      ];

  List<Widget> _authFields(BuildContext context) {
    return [
      OutlinedButton(
        onPressed: _busy ? null : () => _do(widget.controller.signInWithGoogle),
        child: const Text('Continue with Google'),
      ),
      Padding(
        padding: const EdgeInsets.symmetric(vertical: 18),
        child: Row(
          children: [
            const Expanded(child: Divider()),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12),
              child: Text('or with email', style: context.small),
            ),
            const Expanded(child: Divider()),
          ],
        ),
      ),
      ..._label(context, 'Email'),
      TextFormField(
        controller: _email,
        keyboardType: TextInputType.emailAddress,
        textInputAction: TextInputAction.next,
        autocorrect: false,
        autofillHints: const [AutofillHints.email],
        validator: (value) => (value ?? '').contains('@') ? null : 'Enter a valid email',
      ),
      const SizedBox(height: 16),
      ..._label(context, 'Password'),
      TextFormField(
        controller: _password,
        obscureText: _hidePassword,
        autofillHints: [_isNew ? AutofillHints.newPassword : AutofillHints.password],
        onFieldSubmitted: (_) => _submitAuth(),
        validator: (value) => (value ?? '').length < 6 ? 'Use at least 6 characters' : null,
        decoration: InputDecoration(
          suffixIcon: IconButton(
            tooltip: _hidePassword ? 'Show password' : 'Hide password',
            onPressed: () => setState(() => _hidePassword = !_hidePassword),
            icon: Icon(
              _hidePassword ? Icons.visibility_outlined : Icons.visibility_off_outlined,
              size: 20,
              color: context.colors.inkFaint,
            ),
          ),
        ),
      ),
      const SizedBox(height: 20),
      _submit(_isNew ? 'Create account' : 'Sign in', _submitAuth),
      const SizedBox(height: 8),
      TextButton(
        onPressed: _busy
            ? null
            : () => setState(() {
                  _isNew = !_isNew;
                  _error = null;
                }),
        child: Text(_isNew ? 'I already have an account' : 'Create an account'),
      ),
    ];
  }

  List<Widget> _teamFields(BuildContext context) {
    return [
      Segmented<bool>(
        value: _joining,
        options: const {false: 'Create a team', true: 'Join with a code'},
        onChanged: (value) => setState(() {
          _joining = value;
          _error = null;
        }),
      ),
      const SizedBox(height: 20),
      if (_joining) ...[
        ..._label(context, 'Invite code'),
        TextFormField(
          key: const ValueKey('invite'),
          controller: _inviteCode,
          textCapitalization: TextCapitalization.characters,
          autocorrect: false,
          style: AppTheme.mono(fontSize: 16, color: context.colors.ink),
          decoration: const InputDecoration(hintText: 'PAY-7K2M-Q9XD'),
          validator: (value) => (value ?? '').trim().isEmpty ? 'Enter the code from your team leader' : null,
        ),
      ] else ...[
        ..._label(context, 'Team name'),
        TextFormField(
          key: const ValueKey('team'),
          controller: _teamName,
          textCapitalization: TextCapitalization.sentences,
          maxLength: 100,
          decoration: const InputDecoration(hintText: 'Payments on-call', counterText: ''),
          validator: (value) => (value ?? '').trim().isEmpty ? 'Give your team a name' : null,
        ),
      ],
      const SizedBox(height: 20),
      _submit(_joining ? 'Join team' : 'Create team', _submitTeam),
      const SizedBox(height: 8),
      TextButton(onPressed: _busy ? null : widget.controller.signOut, child: const Text('Sign out')),
    ];
  }

  Widget _submit(String label, VoidCallback onPressed) =>
      ElevatedButton(onPressed: _busy ? null : onPressed, child: _busy ? const Spinner() : Text(label));
}

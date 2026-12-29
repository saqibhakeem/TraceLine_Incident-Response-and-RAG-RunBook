import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'screens/home_shell.dart';
import 'screens/login_screen.dart';
import 'state/auth_controller.dart';
import 'state/theme_controller.dart';
import 'theme/app_theme.dart';
import 'widgets/shared_widgets.dart';

final _navigator = GlobalKey<NavigatorState>();

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();

  const supabaseUrl = String.fromEnvironment('SUPABASE_URL');
  const supabaseAnonKey = String.fromEnvironment('SUPABASE_ANON_KEY');
  if (supabaseUrl.isNotEmpty && supabaseAnonKey.isNotEmpty) {
    await Supabase.initialize(
      url: supabaseUrl,
      anonKey: supabaseAnonKey,
    );
  }

  final theme = ThemeController();
  await theme.init();
  final controller = AuthController()
    ..onSignedOut = (() => _navigator.currentState?.popUntil((route) => route.isFirst))
    ..init();
  runApp(TraceLineApp(controller: controller, theme: theme));
}

class TraceLineApp extends StatelessWidget {
  final AuthController controller;
  final ThemeController theme;

  const TraceLineApp({super.key, required this.controller, required this.theme});

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: theme,
      builder: (context, _) => MaterialApp(
        title: 'TraceLine',
        navigatorKey: _navigator,
        debugShowCheckedModeBanner: false,
        theme: AppTheme.light(),
        darkTheme: AppTheme.dark(),
        themeMode: theme.mode,
        home: ListenableBuilder(
          listenable: controller,
          builder: (context, _) {
            if (controller.initializing) return const _StartScreen();
            if (!controller.isAuthenticated || controller.needsTeam) return LoginScreen(controller: controller);
            if (controller.activeTeam == null) return _StartScreen(controller: controller);
            return HomeShell(controller: controller, theme: theme);
          },
        ),
      ),
    );
  }
}

/// Shown while the workspace loads, and when the server cannot be reached.
class _StartScreen extends StatelessWidget {
  final AuthController? controller;

  const _StartScreen({this.controller});

  @override
  Widget build(BuildContext context) {
    final error = controller?.authError;
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Center(child: Logo(size: 48)),
                const SizedBox(height: 24),
                if (error == null) ...[
                  const Center(child: Spinner(size: 22)),
                  const WaitHint(),
                ] else ...[
                  ErrorNote(error, onRetry: controller!.retry),
                  const SizedBox(height: 8),
                  TextButton(onPressed: controller!.signOut, child: const Text('Sign out')),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}

import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'screens/home_shell.dart';
import 'screens/login_screen.dart';
import 'state/auth_controller.dart';
import 'theme/app_theme.dart';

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

  final controller = AuthController()..init();
  runApp(TraceLineApp(controller: controller));
}

class TraceLineApp extends StatelessWidget {
  final AuthController controller;

  const TraceLineApp({super.key, required this.controller});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'TraceLine',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light(),
      home: ListenableBuilder(
        listenable: controller,
        builder: (context, _) {
          if (controller.initializing) {
            return const Scaffold(
              body: Center(
                child: CircularProgressIndicator(color: AppColors.obsidian),
              ),
            );
          }

          if (!controller.isAuthenticated ||
              controller.needsTeam ||
              controller.activeTeam == null) {
            return LoginScreen(controller: controller);
          }

          return HomeShell(controller: controller);
        },
      ),
    );
  }
}

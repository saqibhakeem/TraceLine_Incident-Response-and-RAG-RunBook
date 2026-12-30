import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

class ThemeController extends ChangeNotifier {
  static const _key = 'traceline_theme';

  ThemeMode _mode = ThemeMode.system;
  ThemeMode get mode => _mode;

  Future<void> init() async {
    final saved = (await SharedPreferences.getInstance()).getString(_key);
    _mode = ThemeMode.values.where((m) => m.name == saved).firstOrNull ?? ThemeMode.system;
    notifyListeners();
  }

  Future<void> choose(ThemeMode mode) async {
    _mode = mode;
    notifyListeners();
    await (await SharedPreferences.getInstance()).setString(_key, mode.name);
  }
}

import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

class AppColors {
  static const canvas = Color(0xFFF8FAFC);
  static const surface = Color(0xFFFFFFFF);
  static const mutedSurface = Color(0xFFF1F5F9);
  static const border = Color(0xFFE2E8F0);
  static const inputBorder = Color(0xFFCBD5E1);

  static const inkPrimary = Color(0xFF0F172A);
  static const inkSecondary = Color(0xFF475569);
  static const inkMuted = Color(0xFF64748B);

  static const obsidian = Color(0xFF18181B);
  static const obsidianBorder = Color(0xFF27272A);
  static const accentBlue = Color(0xFF2563EB);

  static const blueBg = Color(0xFFEFF6FF);
  static const blueText = Color(0xFF1D4ED8);
  static const blueBorder = Color(0xFFBFDBFE);

  static const sev1Bg = Color(0xFFFEF2F2);
  static const sev1Text = Color(0xFFB91C1C);
  static const sev1Border = Color(0xFFFECACA);

  static const sev2Bg = Color(0xFFFFF7ED);
  static const sev2Text = Color(0xFFC2410C);
  static const sev2Border = Color(0xFFFED7AA);

  static const sev3Bg = Color(0xFFFFFBEB);
  static const sev3Text = Color(0xFFB45309);
  static const sev3Border = Color(0xFFFDE68A);

  static const resolvedBg = Color(0xFFECFDF5);
  static const resolvedText = Color(0xFF047857);
  static const resolvedBorder = Color(0xFFA7F3D0);
}

class AppTheme {
  static TextStyle mono({
    double fontSize = 12,
    FontWeight fontWeight = FontWeight.w400,
    Color color = AppColors.inkPrimary,
    double? height,
  }) {
    return GoogleFonts.jetBrainsMono(
      fontSize: fontSize,
      fontWeight: fontWeight,
      color: color,
      height: height,
    );
  }

  static ThemeData light() {
    final base = ThemeData(
      useMaterial3: true,
      brightness: Brightness.light,
      scaffoldBackgroundColor: AppColors.canvas,
      colorScheme: const ColorScheme.light(
        primary: AppColors.obsidian,
        onPrimary: Colors.white,
        secondary: AppColors.accentBlue,
        surface: AppColors.surface,
        onSurface: AppColors.inkPrimary,
        error: AppColors.sev1Text,
      ),
    );

    final textTheme = GoogleFonts.interTextTheme(base.textTheme).apply(
      bodyColor: AppColors.inkPrimary,
      displayColor: AppColors.inkPrimary,
    );

    return base.copyWith(
      textTheme: textTheme,
      appBarTheme: AppBarTheme(
        backgroundColor: AppColors.surface,
        foregroundColor: AppColors.inkPrimary,
        elevation: 0,
        scrolledUnderElevation: 0,
        surfaceTintColor: Colors.transparent,
        titleTextStyle: GoogleFonts.inter(
          fontSize: 16,
          fontWeight: FontWeight.w600,
          color: AppColors.inkPrimary,
          letterSpacing: -0.3,
        ),
        shape: const Border(
          bottom: BorderSide(color: AppColors.border, width: 1),
        ),
      ),
      cardTheme: CardThemeData(
        color: AppColors.surface,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: const BorderSide(color: AppColors.border, width: 1),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: AppColors.surface,
        contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
        hintStyle: GoogleFonts.inter(fontSize: 13, color: AppColors.inkMuted),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(8),
          borderSide: const BorderSide(color: AppColors.inputBorder),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(8),
          borderSide: const BorderSide(color: AppColors.inputBorder),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(8),
          borderSide: const BorderSide(color: AppColors.obsidian, width: 1.5),
        ),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: AppColors.obsidian,
          foregroundColor: Colors.white,
          elevation: 0,
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 13),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(8),
          ),
          textStyle: GoogleFonts.inter(
            fontSize: 13,
            fontWeight: FontWeight.w600,
          ),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: AppColors.inkPrimary,
          backgroundColor: AppColors.surface,
          side: const BorderSide(color: AppColors.inputBorder),
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(8),
          ),
          textStyle: GoogleFonts.inter(
            fontSize: 13,
            fontWeight: FontWeight.w500,
          ),
        ),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: AppColors.surface,
        indicatorColor: AppColors.mutedSurface,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        height: 64,
        labelTextStyle: WidgetStateProperty.resolveWith((states) {
          final selected = states.contains(WidgetState.selected);
          return GoogleFonts.inter(
            fontSize: 11,
            fontWeight: selected ? FontWeight.w600 : FontWeight.w500,
            color: selected ? AppColors.inkPrimary : AppColors.inkMuted,
          );
        }),
      ),
    );
  }
}

class SeverityColors {
  final Color bg;
  final Color text;
  final Color border;

  const SeverityColors({
    required this.bg,
    required this.text,
    required this.border,
  });

  static SeverityColors forSeverity(String severity) {
    switch (severity.toUpperCase()) {
      case 'SEV-1':
        return const SeverityColors(
          bg: AppColors.sev1Bg,
          text: AppColors.sev1Text,
          border: AppColors.sev1Border,
        );
      case 'SEV-2':
        return const SeverityColors(
          bg: AppColors.sev2Bg,
          text: AppColors.sev2Text,
          border: AppColors.sev2Border,
        );
      case 'SEV-3':
        return const SeverityColors(
          bg: AppColors.sev3Bg,
          text: AppColors.sev3Text,
          border: AppColors.sev3Border,
        );
      default:
        return const SeverityColors(
          bg: AppColors.mutedSurface,
          text: AppColors.inkSecondary,
          border: AppColors.border,
        );
    }
  }
}

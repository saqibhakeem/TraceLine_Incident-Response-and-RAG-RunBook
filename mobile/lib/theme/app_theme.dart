import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

/// The same color tokens as the web app (web/src/index.css).
class Palette extends ThemeExtension<Palette> {
  final Color canvas, surface, sunken, line, lineStrong;
  final Color ink, inkSoft, inkFaint;
  final Color action, actionInk;
  final Color link, linkSoft, linkLine;
  final Color term, termLine, termInk, termFaint;
  final Color bad, badSoft, badLine, badSolid;
  final Color warn, warnSoft, warnLine, warnSolid;
  final Color good, goodSolid;

  const Palette({
    required this.canvas,
    required this.surface,
    required this.sunken,
    required this.line,
    required this.lineStrong,
    required this.ink,
    required this.inkSoft,
    required this.inkFaint,
    required this.action,
    required this.actionInk,
    required this.link,
    required this.linkSoft,
    required this.linkLine,
    required this.term,
    required this.termLine,
    required this.termInk,
    required this.termFaint,
    required this.bad,
    required this.badSoft,
    required this.badLine,
    required this.badSolid,
    required this.warn,
    required this.warnSoft,
    required this.warnLine,
    required this.warnSolid,
    required this.good,
    required this.goodSolid,
  });

  static const light = Palette(
    canvas: Color(0xFFF8FAFC),
    surface: Color(0xFFFFFFFF),
    sunken: Color(0xFFF1F5F9),
    line: Color(0xFFE2E8F0),
    lineStrong: Color(0xFFCBD5E1),
    ink: Color(0xFF0F172A),
    inkSoft: Color(0xFF475569),
    inkFaint: Color(0xFF5A687D),
    action: Color(0xFF18181B),
    actionInk: Color(0xFFFFFFFF),
    link: Color(0xFF2563EB),
    linkSoft: Color(0xFFEFF6FF),
    linkLine: Color(0xFFBFDBFE),
    term: Color(0xFF18181B),
    termLine: Color(0xFF27272A),
    termInk: Color(0xFFF8FAFC),
    termFaint: Color(0xFFA1A1AA),
    bad: Color(0xFFB91C1C),
    badSoft: Color(0xFFFEF2F2),
    badLine: Color(0xFFFECACA),
    badSolid: Color(0xFFDC2626),
    warn: Color(0xFF92400E),
    warnSoft: Color(0xFFFFFBEB),
    warnLine: Color(0xFFFDE68A),
    warnSolid: Color(0xFFF59E0B),
    good: Color(0xFF047857),
    goodSolid: Color(0xFF059669),
  );

  static const dark = Palette(
    canvas: Color(0xFF161618),
    surface: Color(0xFF1E1E21),
    sunken: Color(0xFF29292D),
    line: Color(0xFF333338),
    lineStrong: Color(0xFF4A4A52),
    ink: Color(0xFFF1F1F3),
    inkSoft: Color(0xFFC3C3CA),
    inkFaint: Color(0xFF9C9CA6),
    action: Color(0xFFF1F1F3),
    actionInk: Color(0xFF161618),
    link: Color(0xFF8AB4FF),
    linkSoft: Color(0xFF1D2A44),
    linkLine: Color(0xFF2F4570),
    term: Color(0xFF0E0E10),
    termLine: Color(0xFF333338),
    termInk: Color(0xFFEDEDF0),
    termFaint: Color(0xFF9C9CA6),
    bad: Color(0xFFFCA5A5),
    badSoft: Color(0xFF3A1D1F),
    badLine: Color(0xFF63292C),
    badSolid: Color(0xFFDC2626),
    warn: Color(0xFFFCD34D),
    warnSoft: Color(0xFF35290F),
    warnLine: Color(0xFF5E4715),
    warnSolid: Color(0xFFF59E0B),
    good: Color(0xFF6EE7B7),
    goodSolid: Color(0xFF059669),
  );

  @override
  Palette copyWith() => this;

  // The two themes switch at once, there is nothing to blend
  @override
  Palette lerp(Palette? other, double t) => t < 0.5 || other == null ? this : other;
}

extension AppStyle on BuildContext {
  Palette get colors => Theme.of(this).extension<Palette>() ?? Palette.light;

  // Built on the theme, so the font also reaches buttons and menus, which do not inherit it
  TextStyle _text(double size, double height, Color color, [FontWeight weight = FontWeight.w400, double spacing = 0]) =>
      (Theme.of(this).textTheme.bodyMedium ?? const TextStyle()).copyWith(
        fontSize: size,
        height: height,
        color: color,
        fontWeight: weight,
        letterSpacing: spacing,
      );

  TextStyle get pageTitle => _text(24, 1.3, colors.ink, FontWeight.w600, -0.5);
  TextStyle get sectionTitle => _text(18, 1.35, colors.ink, FontWeight.w600, -0.3);
  TextStyle get strong => _text(15, 1.4, colors.ink, FontWeight.w500);
  TextStyle get body => _text(15, 1.5, colors.ink);
  TextStyle get soft => _text(15, 1.5, colors.inkSoft);
  TextStyle get small => _text(13, 1.45, colors.inkFaint);
}

class AppTheme {
  static TextStyle mono({double fontSize = 13, FontWeight fontWeight = FontWeight.w400, Color? color, double? height}) {
    // Joined characters would show != as one symbol, and commands must be shown exactly
    return GoogleFonts.jetBrainsMono(
      fontSize: fontSize,
      fontWeight: fontWeight,
      color: color,
      height: height,
      fontFeatures: const [FontFeature.disable('liga'), FontFeature.disable('calt')],
    );
  }

  static ThemeData light() => _build(Palette.light, Brightness.light);

  static ThemeData dark() => _build(Palette.dark, Brightness.dark);

  static ThemeData _build(Palette c, Brightness brightness) {
    final base = ThemeData(
      useMaterial3: true,
      brightness: brightness,
      scaffoldBackgroundColor: c.canvas,
      extensions: [c],
      colorScheme: ColorScheme.fromSeed(seedColor: c.link, brightness: brightness).copyWith(
        primary: c.action,
        onPrimary: c.actionInk,
        secondary: c.link,
        surface: c.surface,
        onSurface: c.ink,
        error: c.bad,
      ),
    );
    final buttonShape = RoundedRectangleBorder(borderRadius: BorderRadius.circular(8));
    final buttonText = GoogleFonts.inter(fontSize: 15, fontWeight: FontWeight.w500);
    OutlineInputBorder border(Color color, [double width = 1]) =>
        OutlineInputBorder(borderRadius: BorderRadius.circular(8), borderSide: BorderSide(color: color, width: width));

    return base.copyWith(
      textTheme: GoogleFonts.interTextTheme(base.textTheme).apply(bodyColor: c.ink, displayColor: c.ink),
      dividerTheme: DividerThemeData(color: c.line, thickness: 1, space: 1),
      progressIndicatorTheme: ProgressIndicatorThemeData(color: c.ink),
      appBarTheme: AppBarTheme(
        backgroundColor: c.surface,
        foregroundColor: c.ink,
        elevation: 0,
        scrolledUnderElevation: 0,
        surfaceTintColor: Colors.transparent,
        titleTextStyle: GoogleFonts.inter(fontSize: 16, fontWeight: FontWeight.w600, color: c.ink),
        shape: Border(bottom: BorderSide(color: c.line)),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: c.surface,
        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
        hintStyle: GoogleFonts.inter(fontSize: 15, color: c.inkFaint),
        errorStyle: TextStyle(fontSize: 13, color: c.bad),
        errorMaxLines: 3,
        border: border(c.lineStrong),
        enabledBorder: border(c.lineStrong),
        focusedBorder: border(c.link, 2),
        errorBorder: border(c.bad),
        focusedErrorBorder: border(c.bad, 2),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: c.action,
          foregroundColor: c.actionInk,
          disabledBackgroundColor: c.sunken,
          disabledForegroundColor: c.inkFaint,
          elevation: 0,
          minimumSize: const Size(48, 48),
          padding: const EdgeInsets.symmetric(horizontal: 18),
          shape: buttonShape,
          textStyle: buttonText,
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: c.ink,
          backgroundColor: c.surface,
          side: BorderSide(color: c.lineStrong),
          minimumSize: const Size(48, 48),
          padding: const EdgeInsets.symmetric(horizontal: 16),
          shape: buttonShape,
          textStyle: buttonText,
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(
          foregroundColor: c.link,
          minimumSize: const Size(48, 48),
          padding: const EdgeInsets.symmetric(horizontal: 8),
          textStyle: buttonText,
        ),
      ),
      snackBarTheme: SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        backgroundColor: c.action,
        contentTextStyle: GoogleFonts.inter(fontSize: 15, color: c.actionInk),
        actionTextColor: c.actionInk,
        shape: buttonShape,
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: c.surface,
        surfaceTintColor: Colors.transparent,
        indicatorColor: c.sunken,
        height: 68,
        labelTextStyle: WidgetStateProperty.resolveWith((states) {
          final selected = states.contains(WidgetState.selected);
          return GoogleFonts.inter(
            fontSize: 12,
            fontWeight: selected ? FontWeight.w600 : FontWeight.w500,
            color: selected ? c.ink : c.inkFaint,
          );
        }),
        iconTheme: WidgetStateProperty.resolveWith(
          (states) => IconThemeData(size: 23, color: states.contains(WidgetState.selected) ? c.ink : c.inkFaint),
        ),
      ),
    );
  }
}

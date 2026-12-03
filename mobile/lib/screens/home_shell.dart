import 'package:flutter/material.dart';
import '../state/auth_controller.dart';
import '../theme/app_theme.dart';
import 'incidents_tab.dart';
import 'quick_triage_tab.dart';
import 'workspace_tab.dart';

class HomeShell extends StatefulWidget {
  final AuthController controller;

  const HomeShell({super.key, required this.controller});

  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  int _selectedIndex = 0;

  @override
  Widget build(BuildContext context) {
    final teamName = widget.controller.activeTeam?.teamName ?? 'TraceLine';
    final openCount = widget.controller.activeTeam?.stats.openIncidents ?? 0;

    return Scaffold(
      appBar: AppBar(
        title: Row(
          children: [
            Container(
              width: 26,
              height: 26,
              decoration: BoxDecoration(
                color: AppColors.obsidian,
                borderRadius: BorderRadius.circular(6),
              ),
              child: const Icon(Icons.terminal, color: Colors.white, size: 14),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                teamName,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w600,
                  color: AppColors.inkPrimary,
                ),
              ),
            ),
          ],
        ),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 16),
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
              decoration: BoxDecoration(
                color: openCount > 0 ? AppColors.sev1Bg : AppColors.resolvedBg,
                borderRadius: BorderRadius.circular(20),
                border: Border.all(
                  color: openCount > 0
                      ? AppColors.sev1Border
                      : AppColors.resolvedBorder,
                ),
              ),
              child: Text(
                '$openCount OPEN',
                style: AppTheme.mono(
                  fontSize: 11,
                  fontWeight: FontWeight.w600,
                  color: openCount > 0
                      ? AppColors.sev1Text
                      : AppColors.resolvedText,
                ),
              ),
            ),
          ),
        ],
      ),
      body: IndexedStack(
        index: _selectedIndex,
        children: [
          IncidentsTab(controller: widget.controller),
          QuickTriageTab(controller: widget.controller),
          WorkspaceTab(controller: widget.controller),
        ],
      ),
      bottomNavigationBar: Container(
        decoration: const BoxDecoration(
          border: Border(top: BorderSide(color: AppColors.border)),
        ),
        child: NavigationBar(
          selectedIndex: _selectedIndex,
          onDestinationSelected: (idx) => setState(() => _selectedIndex = idx),
          destinations: const [
            NavigationDestination(
              icon: Icon(Icons.warning_amber_outlined),
              selectedIcon: Icon(Icons.warning_amber),
              label: 'Incidents',
            ),
            NavigationDestination(
              icon: Icon(Icons.bolt_outlined),
              selectedIcon: Icon(Icons.bolt),
              label: 'Quick Triage',
            ),
            NavigationDestination(
              icon: Icon(Icons.workspaces_outlined),
              selectedIcon: Icon(Icons.workspaces),
              label: 'Workspace',
            ),
          ],
        ),
      ),
    );
  }
}

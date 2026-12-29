import 'package:flutter/material.dart';
import '../state/auth_controller.dart';
import '../state/theme_controller.dart';
import 'incident_detail_screen.dart';
import 'incidents_tab.dart';
import 'quick_triage_tab.dart';
import 'runbooks_tab.dart';
import 'workspace_tab.dart';

class HomeShell extends StatefulWidget {
  final AuthController controller;
  final ThemeController theme;

  const HomeShell({super.key, required this.controller, required this.theme});

  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  static const _triageTab = 1;
  int _tab = 0;

  void _openIncident(String id) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(builder: (_) => IncidentDetailScreen(controller: widget.controller, incidentId: id)),
    );
  }

  void _triageReady(String id) {
    final watching = _tab == _triageTab && (ModalRoute.of(context)?.isCurrent ?? true);
    if (watching) {
      _openIncident(id);
      return;
    }
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: const Text('Your triage is ready'),
        duration: const Duration(seconds: 10),
        action: SnackBarAction(label: 'Open', onPressed: () => _openIncident(id)),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final open = widget.controller.incidents.where((i) => i.isOpen).length;
    Widget incidentsIcon(IconData icon) =>
        Badge(isLabelVisible: open > 0, label: Text('$open'), child: Icon(icon));

    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: IndexedStack(
          index: _tab,
          children: [
            IncidentsTab(
              controller: widget.controller,
              active: _tab == 0,
              onNew: () => setState(() => _tab = _triageTab),
            ),
            QuickTriageTab(controller: widget.controller, onReady: _triageReady),
            RunbooksTab(controller: widget.controller),
            WorkspaceTab(controller: widget.controller, theme: widget.theme),
          ],
        ),
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tab,
        onDestinationSelected: (index) {
          FocusManager.instance.primaryFocus?.unfocus();
          setState(() => _tab = index);
        },
        destinations: [
          NavigationDestination(
            icon: incidentsIcon(Icons.notifications_none),
            selectedIcon: incidentsIcon(Icons.notifications),
            label: 'Incidents',
          ),
          const NavigationDestination(icon: Icon(Icons.bolt_outlined), selectedIcon: Icon(Icons.bolt), label: 'Triage'),
          const NavigationDestination(
            icon: Icon(Icons.description_outlined),
            selectedIcon: Icon(Icons.description),
            label: 'Runbooks',
          ),
          const NavigationDestination(icon: Icon(Icons.group_outlined), selectedIcon: Icon(Icons.group), label: 'Team'),
        ],
      ),
    );
  }
}

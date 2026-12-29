import 'package:flutter/material.dart';
import '../services/api_client.dart';
import '../theme/app_theme.dart';
import '../widgets/shared_widgets.dart';

/// Returns true when the incident was resolved.
class ResolveScreen extends StatefulWidget {
  final ApiClient api;
  final String incidentId;
  final List<String> doneSteps;

  const ResolveScreen({super.key, required this.api, required this.incidentId, required this.doneSteps});

  @override
  State<ResolveScreen> createState() => _ResolveScreenState();
}

class _ResolveScreenState extends State<ResolveScreen> {
  final _form = GlobalKey<FormState>();
  final _cause = TextEditingController();
  late final _fix = TextEditingController(text: widget.doneSteps.join('\n'));
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _cause.dispose();
    _fix.dispose();
    super.dispose();
  }

  String? _check(String? value) => (value ?? '').trim().length < 5 ? 'Write at least 5 characters' : null;

  Future<void> _submit() async {
    if (!_form.currentState!.validate()) return;
    FocusScope.of(context).unfocus();
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.api.resolveIncident(
        incidentId: widget.incidentId,
        rootCause: _cause.text,
        resolutionSteps: _fix.text,
      );
      if (mounted) Navigator.of(context).pop(true);
    } catch (e) {
      if (mounted) {
        setState(() {
          _busy = false;
          _error = e.toString();
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Resolve incident')),
      body: SafeArea(
        child: Form(
          key: _form,
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Text(
                'TraceLine writes the post-mortem from your answers and keeps it for the next time this happens.',
                style: context.soft,
              ),
              const SizedBox(height: 20),
              if (_error != null) ...[ErrorNote(_error!), const SizedBox(height: 16)],
              Text('What caused it?', style: context.strong),
              const SizedBox(height: 6),
              TextFormField(
                controller: _cause,
                enabled: !_busy,
                minLines: 3,
                maxLines: 6,
                maxLength: 8000,
                textCapitalization: TextCapitalization.sentences,
                validator: _check,
                decoration:
                    const InputDecoration(hintText: 'A nightly job left connections open', counterText: ''),
              ),
              const SizedBox(height: 20),
              Text('What fixed it?', style: context.strong),
              const SizedBox(height: 6),
              TextFormField(
                controller: _fix,
                enabled: !_busy,
                minLines: 4,
                maxLines: 10,
                maxLength: 8000,
                textCapitalization: TextCapitalization.sentences,
                validator: _check,
                decoration:
                    const InputDecoration(hintText: 'Ended the idle sessions and set a timeout', counterText: ''),
              ),
              if (widget.doneSteps.isNotEmpty) ...[
                const SizedBox(height: 6),
                Text(
                  'Filled in from the steps marked as done. Change anything that is not right.',
                  style: context.small,
                ),
              ],
              const SizedBox(height: 24),
              ElevatedButton(
                onPressed: _busy ? null : _submit,
                child: Text(_busy ? 'Writing the post-mortem...' : 'Resolve incident'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

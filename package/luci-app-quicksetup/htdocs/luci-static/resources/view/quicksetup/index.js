'use strict';
'require view';
'require form';
'require uci';
'require rpc';
'require ui';

var callFreqList = rpc.declare({
	object: 'iwinfo', method: 'freqlist', params: [ 'device' ], expect: { results: [] }
});
var callTxPowerList = rpc.declare({
	object: 'iwinfo', method: 'txpowerlist', params: [ 'device' ], expect: { results: [] }
});
var callAddVlan = rpc.declare({
	object: 'luci.quicksetup', method: 'add_vlan', params: [ 'vid', 'mode' ]
});
var callConfirm = rpc.declare({ object: 'luci.quicksetup', method: 'confirm' });

function findRadio(band) {
	var dev = uci.sections('wireless', 'wifi-device').filter(function(s) {
		return s.band == band;
	})[0];
	if (!dev)
		return null;
	var iface = uci.sections('wireless', 'wifi-iface').filter(function(s) {
		return s.device == dev['.name'];
	})[0];
	return iface ? { dev: dev['.name'], iface: iface['.name'] } : null;
}

function addBand(map, radio, title, widths, freqs, powers) {
	var s = map.section(form.NamedSection, radio.dev, 'wifi-device', title), o;
	s.anonymous = true;
	s.addremove = false;

	/* Mode = mode + wds on the wifi-iface section */
	o = s.option(form.ListValue, '_mode', _('Mode'));
	o.value('ap', _('Access Point'));
	o.value('ap-wds', _('Access Point (WDS)'));
	o.value('sta', _('Client'));
	o.value('sta-wds', _('Client (WDS)'));
	o.rmempty = false;
	o.cfgvalue = function() {
		var mode = uci.get('wireless', radio.iface, 'mode') == 'sta' ? 'sta' : 'ap';
		return uci.get('wireless', radio.iface, 'wds') == '1' ? mode + '-wds' : mode;
	};
	o.write = function(sid, value) {
		var p = value.split('-');
		uci.set('wireless', radio.iface, 'mode', p[0]);
		if (p[1])
			uci.set('wireless', radio.iface, 'wds', '1');
		else
			uci.unset('wireless', radio.iface, 'wds');
	};
	o.description = _('A plain "Client" cannot be bridged into LAN; use "Client (WDS)" for a transparent bridge.');

	o = s.option(form.Value, '_ssid', _('ESSID'));
	o.datatype = 'maxlength(32)';
	o.rmempty = false;
	o.cfgvalue = function() { return uci.get('wireless', radio.iface, 'ssid'); };
	o.write = function(sid, value) { uci.set('wireless', radio.iface, 'ssid', value); };

	o = s.option(form.ListValue, 'channel', _('Channel'));
	o.value('auto', _('auto'));
	freqs.forEach(function(f) {
		if (!f.restricted)
			o.value(String(f.channel), '%d (%d MHz)'.format(f.channel, f.mhz));
	});

	o = s.option(form.ListValue, 'htmode', _('Width'));
	widths.forEach(function(w) { o.value(w[0], w[1]); });

	o = s.option(form.ListValue, 'txpower', _('Maximum transmit power'));
	o.value('', _('driver default (maximum)'));
	powers.forEach(function(p) { o.value(String(p.dbm), '%d dBm (%d mW)'.format(p.dbm, p.mw)); });
}

return view.extend({
	load: function() {
		return uci.load([ 'network', 'wireless' ]).then(function() {
			var radios = [ findRadio('2g'), findRadio('5g') ];
			return Promise.all(radios.map(function(r) {
				if (!r)
					return Promise.resolve(null);
				return Promise.all([
					L.resolveDefault(callFreqList(r.dev), []),
					L.resolveDefault(callTxPowerList(r.dev), [])
				]).then(function(res) {
					return { radio: r, freqs: res[0], powers: res[1] };
				});
			}));
		});
	},

	render: function(bands) {
		var lanMap, wifiMap, s, o, self = this;

		lanMap = new form.Map('network', _('Quick Setup'));
		s = lanMap.section(form.NamedSection, 'lan', 'interface', _('LAN'));
		o = s.option(form.Value, 'ipaddr', _('LAN IPv4 address'));
		o.datatype = 'ip4addr("nomask")';
		o.placeholder = '192.168.1.20';
		o.rmempty = false;
		o.description = _('When changing the address use "Apply unchecked", then open the new address.');

		wifiMap = new form.Map('wireless');
		if (bands[0])
			addBand(wifiMap, bands[0].radio, _('2.4GHz Wireless'),
				[ [ 'HT20', '20MHz' ], [ 'HT40', '40MHz' ] ], bands[0].freqs, bands[0].powers);
		if (bands[1])
			addBand(wifiMap, bands[1].radio, _('5GHz Wireless'),
				[ [ 'VHT20', '20MHz' ], [ 'VHT40', '40MHz' ], [ 'VHT80', '80MHz' ] ], bands[1].freqs, bands[1].powers);

		return Promise.all([ lanMap.render(), wifiMap.render() ]).then(function(nodes) {
			return E('div', {}, nodes);
		});
	},

	renderVlan: function() {
		var self = this;
		var input = E('input', {
			'type': 'number', 'class': 'cbi-input-text', 'min': 1, 'max': 4094, 'step': 1, 'placeholder': '1-4094'
		});

		var apply = new ui.ComboButton('0', { '0': _('Save & Apply'), '1': _('Apply unchecked') }, {
			classes: {
				'0': 'btn cbi-button cbi-button-apply important',
				'1': 'btn cbi-button cbi-button-negative important'
			},
			click: function(ev, value) {
				return self.submitVlan(input, value == '1' ? 'apply' : 'checked');
			}
		}).render();

		var panel = E('div', { 'style': 'display:none' }, [
			E('div', { 'class': 'cbi-value' }, [
				E('label', { 'class': 'cbi-value-title' }, _('VLAN ID')),
				E('div', { 'class': 'cbi-value-field' }, input)
			]),
			E('div', { 'class': 'cbi-page-actions' }, [
				apply, ' ',
				E('button', {
					'class': 'btn cbi-button cbi-button-save',
					'click': function() { return self.submitVlan(input, 'save'); }
				}, _('Save')), ' ',
				E('button', {
					'class': 'btn cbi-button cbi-button-reset',
					'click': function() { input.value = ''; }
				}, _('Reset'))
			])
		]);

		return E('div', { 'class': 'cbi-section', 'style': 'margin-top:2em' }, [
			E('button', {
				'class': 'btn cbi-button cbi-button-add',
				'click': function() {
					panel.style.display = panel.style.display == 'none' ? '' : 'none';
				}
			}, _('Add VLAN')),
			panel
		]);
	},

	submitVlan: function(input, mode) {
		var vid = input.value.trim();
		var notify = function(msg, type) { ui.addNotification(null, E('p', msg), type); };

		if (!/^[1-9][0-9]{0,3}$/.test(vid) || +vid > 4094) {
			notify(_('VLAN ID must be a number from 1 to 4094'), 'danger');
			return Promise.resolve();
		}

		return callAddVlan(vid, mode).then(function(res) {
			if (!res || !res.ok)
				return notify((res && res.message) || _('Request failed'), 'danger');
			if (mode != 'checked')
				return notify(res.message, 'info');

			/* Checked apply: confirm once the router is reachable again,
			   otherwise the backend rolls back after 60 seconds. */
			notify(_('Applying, waiting for the router...'), 'info');
			var tries = 0;
			var ping = function() {
				return callConfirm().then(function(r) {
					if (!r || !r.ok)
						throw new Error();
					notify(_('VLAN %s applied').format(vid), 'info');
				}).catch(function() {
					if (++tries < 15)
						window.setTimeout(ping, 3000);
					else
						notify(_('No answer: the change will be rolled back'), 'danger');
				});
			};
			window.setTimeout(ping, 8000);
		}).catch(function(e) { notify(e.message, 'danger'); });
	},

	addFooter: function() {
		/* Standard Save & Apply / Save / Reset footer, then the VLAN block */
		return E('div', {}, [ this.super('addFooter', []), this.renderVlan() ]);
	}
});

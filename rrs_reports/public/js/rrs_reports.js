// Copyright (c) 2026, RRS Surgica and contributors
// General enhancements for RRS Reports and Desk Controls

(function () {
	function uniq_by_value(arr) {
		if (!arr) return [];
		if (typeof arr.uniqBy === "function") {
			return arr.uniqBy(function (opt) { return opt.value; });
		}
		let seen = new Set();
		return arr.filter(function (opt) {
			if (!opt || seen.has(opt.value)) return false;
			seen.add(opt.value);
			return true;
		});
	}

	function is_match(opt, query) {
		if (!query) return true;
		let q = query.toLowerCase();
		let l = String(opt.label != null ? opt.label : "").toLowerCase();
		let v = String(opt.value != null ? opt.value : "").toLowerCase();
		let d = String(opt.description != null ? opt.description : "").toLowerCase();
		return l.includes(q) || v.includes(q) || d.includes(q);
	}

	function enhance_multiselect_control(control) {
		if (!control || control._rrs_enhanced) return;
		control._rrs_enhanced = true;

		control._all_options = control._all_options || [];

		let orig_set_options = control.set_options.bind(control);
		control.set_options = function () {
			return orig_set_options().then(function () {
				let current_opts = control._options || [];
				control._all_options = uniq_by_value(
					(control._all_options || [])
						.concat(current_opts)
						.concat(control._selected_values || [])
				);
				return control._all_options;
			});
		};

		control.select_all_options = function () {
			let txt = (this.$filter_input.val() || "").trim();
			let all_opts = uniq_by_value(
				(this._all_options || [])
					.concat(this._options || [])
					.concat(this._selected_values || [])
			);

			if (txt) {
				let matching = all_opts.filter(function (opt) {
					return is_match(opt, txt);
				});
				matching.forEach(function (opt) {
					if (!control.values.includes(opt.value)) {
						control.values.push(opt.value);
					}
					if (!control._selected_values.some(function (s) { return s.value === opt.value; })) {
						control._selected_values.push(opt);
					}
				});
				this.update_status();
				this.set_selectable_items(matching);
				this.parse_validate_and_set_in_model("");
			} else {
				let self = this;
				let do_select_all = function (opts) {
					self.values = opts.map(function (opt) { return opt.value; });
					self._selected_values = opts.slice();
					self.update_status();
					self.set_selectable_items(opts);
					self.parse_validate_and_set_in_model("");
				};

				if (this._all_options && this._all_options.length) {
					do_select_all(this._all_options);
				} else if (all_opts.length) {
					this._all_options = all_opts;
					do_select_all(all_opts);
				} else {
					this.set_options().then(function () {
						let opts = self._all_options || self._options || [];
						do_select_all(opts);
					});
				}
			}
		};

		control.clear_all_selections = function () {
			this.values = [];
			this._selected_values = [];
			this.update_status();
			let txt = (this.$filter_input.val() || "").trim();
			let all_opts = this._all_options || this._options || [];
			if (txt) {
				let matching = all_opts.filter(function (opt) {
					return is_match(opt, txt);
				});
				this.set_selectable_items(matching);
			} else {
				this.set_selectable_items(all_opts);
			}
			this.parse_validate_and_set_in_model("");
		};

		control.$list_wrapper.off("input", "input");
		control.$list_wrapper.on(
			"input",
			"input",
			frappe.utils.debounce(function (e) {
				let txt = (e.target.value || "").trim();
				control.set_options().then(function () {
					let all_opts = uniq_by_value(
						(control._all_options || [])
							.concat(control._options || [])
							.concat(control._selected_values || [])
					);
					control._all_options = all_opts;

					if (!txt) {
						control._options = all_opts;
						control.set_selectable_items(all_opts);
						return;
					}

					let matching = all_opts.filter(function (opt) {
						return is_match(opt, txt);
					});

					// Matching results placed strictly at top
					matching.sort(function (a, b) {
						let a_sel = control.values.includes(a.value) ? 1 : 0;
						let b_sel = control.values.includes(b.value) ? 1 : 0;
						if (a_sel !== b_sel) return b_sel - a_sel;
						return (a.label || a.value).localeCompare(b.label || b.value);
					});

					control.set_selectable_items(matching);
				});
			}, 150)
		);

		control.$list_wrapper.off("show.bs.dropdown");
		control.$list_wrapper.on("show.bs.dropdown", function () {
			control.$filter_input.val("");
			control.set_options().then(function () {
				let all_opts = uniq_by_value(
					(control._all_options || [])
						.concat(control._options || [])
						.concat(control._selected_values || [])
				);
				control._all_options = all_opts;
				control._options = all_opts;
				control.set_selectable_items(all_opts);
				setTimeout(function () {
					control.$filter_input.trigger("focus");
				}, 50);
			});
		});

		control.update_selected_values = function (value) {
			control._selected_values = control._selected_values || [];
			let all_opts = uniq_by_value(
				(control._all_options || [])
					.concat(control._options || [])
					.concat(control._selected_values || [])
			);
			let option = all_opts.find(function (opt) { return opt.value === value; });
			if (option) {
				if (control.values.includes(value)) {
					if (!control._selected_values.some(function (s) { return s.value === value; })) {
						control._selected_values.push(option);
					}
				} else {
					control._selected_values = control._selected_values.filter(function (opt) {
						return opt.value !== value;
					});
				}
			}
		};
	}

	window.rrs_enhance_multiselect = enhance_multiselect_control;

	if (window.frappe && frappe.ui && frappe.ui.form && frappe.ui.form.ControlMultiSelectList && !frappe.ui.form.ControlMultiSelectList._rrs_patched) {
		frappe.ui.form.ControlMultiSelectList._rrs_patched = true;
		let orig_make_input = frappe.ui.form.ControlMultiSelectList.prototype.make_input;
		frappe.ui.form.ControlMultiSelectList.prototype.make_input = function () {
			orig_make_input.apply(this, arguments);
			enhance_multiselect_control(this);
		};
	}

	function get_saved_settings(report) {
		if (report && report.raw_data && report.raw_data._rrs_col_settings) {
			return report.raw_data._rrs_col_settings;
		}
		return {};
	}

	function apply_col_order(columns, order) {
		if (!columns || !columns.length || !order || !order.length) return columns;
		let rank = new Map();
		order.forEach(function (fn, idx) {
			rank.set(fn, idx);
		});
		return columns.slice().sort(function (a, b) {
			let ra = rank.has(a.fieldname) ? rank.get(a.fieldname) : 999999;
			let rb = rank.has(b.fieldname) ? rank.get(b.fieldname) : 999999;
			return ra - rb;
		});
	}

	function save_settings_to_server(report, settings) {
		if (!report || !report.report_name) return;
		if (report.raw_data) {
			report.raw_data._rrs_col_settings = settings;
		}
		frappe.call({
			method: "rrs_reports.stock_ledger_override.save_report_columns",
			args: {
				report_name: report.report_name,
				hidden: JSON.stringify(settings.hidden || []),
				order: JSON.stringify(settings.order || []),
				added: JSON.stringify(settings.added || []),
			},
		});
	}

	function open_column_visibility_dialog(report) {
		let settings = get_saved_settings(report);
		let all_cols = (report.columns || []).filter(function (col) {
			return col && col.fieldname;
		});
		if (!all_cols.length) {
			frappe.msgprint(__("Run the report first to configure columns."));
			return;
		}
		if (settings.order && settings.order.length) {
			all_cols = apply_col_order(all_cols, settings.order);
		}
		let add_col_item = (report.menu_items || []).find(function (m) {
			return m && m.label === __("Add Column");
		});

		let d = new frappe.ui.Dialog({
			title: __("Columns"),
			fields: [
				{
					fieldtype: "HTML",
					fieldname: "columns_list",
				},
			],
			primary_action_label: __("Save"),
			primary_action: function () {
				let new_order = [];
				let new_hidden = [];
				let unchecked = new Set();
				let $list = d.fields_dict.columns_list.$wrapper.find(".rrs-col-item");
				$list.each(function () {
					let fn = $(this).attr("data-fieldname");
					let checked = $(this).find(".rrs-col-check").is(":checked");
					if (fn) {
						new_order.push(fn);
						if (!checked) {
							new_hidden.push(fn);
							unchecked.add(fn);
						}
					}
				});

				let added = (settings.added || []).filter(function (s) {
					return !unchecked.has(s.col_fieldname);
				});
				let next_settings = {
					configured: true,
					hidden: new_hidden,
					order: new_order,
					added: added,
				};

				let hidden_set = new Set(new_hidden);
				report.columns = apply_col_order(report.columns || [], new_order).map(function (col) {
					if (col && col.fieldname) {
						col.hidden = hidden_set.has(col.fieldname) ? 1 : 0;
					}
					return col;
				});
				report.render_datatable();
				save_settings_to_server(report, next_settings);
				d.hide();
			},
			secondary_action_label: add_col_item ? __("Add Column") : undefined,
			secondary_action: add_col_item ? function () {
				d.hide();
				add_col_item.action();
			} : undefined,
		});

		let $wrap = d.fields_dict.columns_list.$wrapper;
		let $ul = $('<div class="rrs-col-list" style="max-height: 420px; overflow-y: auto;"></div>');
		all_cols.forEach(function (col) {
			let label = frappe.utils.escape_html(__(col.label || col.fieldname));
			let checked = col.hidden ? "" : "checked";
			let $row = $(`
				<div class="rrs-col-item" draggable="true" data-fieldname="${frappe.utils.escape_html(col.fieldname)}"
					style="display:flex;align-items:center;justify-content:space-between;padding:6px 8px;border:1px solid var(--border-color);border-radius:6px;margin-bottom:6px;background:var(--fg-color);cursor:grab;">
					<label style="display:flex;align-items:center;gap:8px;margin:0;cursor:pointer;flex:1;">
						<span style="color:var(--text-muted);font-weight:bold;user-select:none;">&#8942;&#8942;</span>
						<input type="checkbox" class="rrs-col-check" ${checked} style="margin:0;">
						<span>${label}</span>
					</label>
					<div style="display:flex;gap:4px;">
						<button type="button" class="btn btn-xs btn-default rrs-col-up" title="${__("Move Up")}">&#9650;</button>
						<button type="button" class="btn btn-xs btn-default rrs-col-down" title="${__("Move Down")}">&#9660;</button>
					</div>
				</div>
			`);
			$ul.append($row);
		});
		$wrap.empty().append($ul);

		$ul.on("click", ".rrs-col-up", function () {
			let $row = $(this).closest(".rrs-col-item");
			let $prev = $row.prev(".rrs-col-item");
			if ($prev.length) $row.insertBefore($prev);
		});
		$ul.on("click", ".rrs-col-down", function () {
			let $row = $(this).closest(".rrs-col-item");
			let $next = $row.next(".rrs-col-item");
			if ($next.length) $row.insertAfter($next);
		});

		let dragged = null;
		$ul.on("dragstart", ".rrs-col-item", function (e) {
			dragged = this;
			e.originalEvent.dataTransfer.effectAllowed = "move";
			$(this).css("opacity", "0.5");
		});
		$ul.on("dragend", ".rrs-col-item", function () {
			$(this).css("opacity", "1");
			dragged = null;
		});
		$ul.on("dragover", ".rrs-col-item", function (e) {
			e.preventDefault();
			if (!dragged || dragged === this) return;
			let rect = this.getBoundingClientRect();
			let after = (e.originalEvent.clientY - rect.top) > rect.height / 2;
			if (after) {
				$(dragged).insertAfter(this);
			} else {
				$(dragged).insertBefore(this);
			}
		});

		d.show();
	}

	function add_columns_button(report) {
		if (!report || !report.page || !report.page.add_inner_button) return;
		if ($(report.page.wrapper).find(".rrs-columns-btn").length) return;
		let $btn = report.page.add_inner_button(__("Columns"), function () {
			open_column_visibility_dialog(report);
		});
		if ($btn && $btn.length) {
			$btn.addClass("rrs-columns-btn");
			$btn.prepend(frappe.utils.icon("setting-gear", "sm") + " ");
		}
	}

	function patch_query_report() {
		if (!(window.frappe && frappe.views && frappe.views.QueryReport)) return false;
		let QR = frappe.views.QueryReport;
		if (!QR.prototype._rrs_col_patched) {
			QR.prototype._rrs_col_patched = true;

			let orig_render = QR.prototype.render_datatable;
			QR.prototype.render_datatable = function () {
				let res = orig_render.apply(this, arguments);
				add_columns_button(this);
				return res;
			};

			let orig_refresh = QR.prototype.refresh;
			QR.prototype.refresh = function () {
				let res = orig_refresh.apply(this, arguments);
				add_columns_button(this);
				return res;
			};

			let orig_add_custom_column = QR.prototype.add_custom_column;
			if (orig_add_custom_column) {
				QR.prototype.add_custom_column = function (custom_column, custom_data, new_column_data, insert_after_index) {
					let res = orig_add_custom_column.apply(this, arguments);
					try {
						let col_meta = Array.isArray(custom_column) ? custom_column[0] : custom_column;
						if (col_meta && new_column_data && this.report_name) {
							let cur = get_saved_settings(this);
							let added = (cur.added || []).slice();
							if (!added.some(function (s) { return s.col_fieldname === col_meta.fieldname; })) {
								added.push({
									doctype: new_column_data.doctype,
									link_fieldname: new_column_data.fieldname,
									field: new_column_data.field,
									label: col_meta.label,
									fieldtype: col_meta.fieldtype,
									options: col_meta.options,
									insert_after: new_column_data.insert_after,
									col_fieldname: col_meta.fieldname,
								});
							}
							let order = (this.columns || []).map(function (c) { return c.fieldname; }).filter(Boolean);
							let hidden = cur.hidden || (this.columns || []).filter(function (c) { return c && c.hidden; }).map(function (c) { return c.fieldname; });
							save_settings_to_server(this, {
								configured: true,
								hidden: hidden,
								order: order,
								added: added,
							});
						}
					} catch (e) {
						// ignore persistence errors
					}
					return res;
				};
			}
		}
		if (frappe.query_report) {
			add_columns_button(frappe.query_report);
		}
		return true;
	}

	function wait_and_patch_query_report() {
		if (patch_query_report()) return;
		let attempts = 0;
		let timer = setInterval(function () {
			attempts += 1;
			if (patch_query_report() || attempts >= 150) {
				clearInterval(timer);
			}
		}, 100);
	}

	wait_and_patch_query_report();
	$(document).on("page-change", function () {
		wait_and_patch_query_report();
	});
})();

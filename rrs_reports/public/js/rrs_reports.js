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

	function get_report_col_settings(report_name) {
		let from_db = (window.frappe && frappe.get_user_settings)
			? frappe.get_user_settings("Report", report_name)
			: {};
		if (from_db && (Array.isArray(from_db.rrs_hidden_cols) || Array.isArray(from_db.rrs_added_cols))) {
			return {
				hidden: from_db.rrs_hidden_cols || [],
				added: from_db.rrs_added_cols || [],
			};
		}
		try {
			let raw_h = localStorage.getItem("rrs_report_hidden_cols:" + report_name);
			let raw_a = localStorage.getItem("rrs_report_added_cols:" + report_name);
			return {
				hidden: raw_h ? JSON.parse(raw_h) : [],
				added: raw_a ? JSON.parse(raw_a) : [],
			};
		} catch (e) {
			return { hidden: [], added: [] };
		}
	}

	function save_report_col_settings(report_name, partial) {
		let cur = get_report_col_settings(report_name);
		let next_hidden = partial.hidden !== undefined ? partial.hidden : cur.hidden;
		let next_added = partial.added !== undefined ? partial.added : cur.added;
		try {
			localStorage.setItem("rrs_report_hidden_cols:" + report_name, JSON.stringify(next_hidden || []));
			localStorage.setItem("rrs_report_added_cols:" + report_name, JSON.stringify(next_added || []));
		} catch (e) {
			// ignore storage errors
		}
		if (window.frappe && frappe.model && frappe.model.user_settings) {
			frappe.model.user_settings.save("Report", report_name, {
				rrs_hidden_cols: next_hidden || [],
				rrs_added_cols: next_added || [],
			});
		}
	}

	function get_hidden_columns(report_name) {
		return get_report_col_settings(report_name).hidden;
	}

	function set_hidden_columns(report_name, hidden) {
		save_report_col_settings(report_name, { hidden: hidden || [] });
	}

	function get_added_columns(report_name) {
		return get_report_col_settings(report_name).added;
	}

	function set_added_columns(report_name, cols) {
		save_report_col_settings(report_name, { added: cols || [] });
	}

	function restore_added_columns(report) {
		if (!report || !report.data || !report.data.length || report._rrs_restoring_cols) return;
		let saved = get_added_columns(report.report_name);
		if (!saved.length) return;

		let existing = new Set((report.columns || []).map(function (c) { return c.fieldname; }));
		let pending = saved.filter(function (s) { return s && s.col_fieldname && !existing.has(s.col_fieldname); });
		if (!pending.length) return;

		report._rrs_restoring_cols = true;
		let promises = pending.map(function (spec) {
			let names = new Set();
			report.data.forEach(function (row) {
				if (row && row[spec.link_fieldname]) {
					if (!spec.dynamic_doctype || row[spec.dynamic_link_field] === spec.doctype) {
						names.add(row[spec.link_fieldname]);
					}
				}
			});
			if (!names.size) return Promise.resolve();

			return frappe.call({
				method: "frappe.desk.query_report.get_data_for_custom_field",
				args: {
					field: spec.field,
					doctype: spec.doctype,
					names: Array.from(names),
				},
			}).then(function (r) {
				let custom_data = (r && r.message) || {};
				let col_def = {
					fieldname: spec.col_fieldname,
					fieldtype: spec.fieldtype || "Data",
					label: spec.label || spec.field,
					options: spec.options,
					width: 100,
					is_custom_column: true,
				};
				let prepared_col = report._rrs_orig_prepare_columns
					? report._rrs_orig_prepare_columns([col_def])[0]
					: col_def;

				if (!report.columns.some(function (c) { return c.fieldname === spec.col_fieldname; })) {
					let idx = report.columns.findIndex(function (c) { return c.fieldname === spec.insert_after; });
					if (idx >= 0) {
						report.columns.splice(idx + 1, 0, prepared_col);
					} else {
						report.columns.push(prepared_col);
					}
					if (report._rrs_all_columns && !report._rrs_all_columns.some(function (c) { return c.fieldname === spec.col_fieldname; })) {
						report._rrs_all_columns.push(prepared_col);
					}
				}
				report.data.forEach(function (row) {
					if (row && row[spec.link_fieldname] != null) {
						if (!spec.dynamic_doctype || row[spec.dynamic_link_field] === spec.doctype) {
							row[spec.col_fieldname] = custom_data[row[spec.link_fieldname]];
						}
					}
				});
			});
		});

		Promise.all(promises).finally(function () {
			report._rrs_restoring_cols = false;
			if (report._rrs_orig_render_datatable) {
				report._rrs_orig_render_datatable.call(report);
			}
		});
	}

	function open_column_visibility_dialog(report) {
		let all_cols = report._rrs_all_columns || report.columns || [];
		if (!all_cols.length) {
			frappe.msgprint(__("Run the report first to configure columns."));
			return;
		}
		let hidden = new Set(get_hidden_columns(report.report_name));
		let fields = all_cols
			.filter(function (col) { return col && col.fieldname; })
			.map(function (col) {
				return {
					fieldtype: "Check",
					fieldname: "col__" + col.fieldname,
					label: __(col.label || col.fieldname),
					default: hidden.has(col.fieldname) ? 0 : 1,
				};
			});

		let add_col_item = (report.menu_items || []).find(function (m) {
			return m && m.label === __("Add Column");
		});

		let d = new frappe.ui.Dialog({
			title: __("Visible Columns"),
			fields: fields,
			primary_action_label: __("Save"),
			primary_action: function (values) {
				let new_hidden = [];
				let unchecked = new Set();
				all_cols.forEach(function (col) {
					if (col && col.fieldname && !values["col__" + col.fieldname]) {
						new_hidden.push(col.fieldname);
						unchecked.add(col.fieldname);
					}
				});
				set_hidden_columns(report.report_name, new_hidden);
				let added = get_added_columns(report.report_name).filter(function (s) {
					return !unchecked.has(s.col_fieldname);
				});
				set_added_columns(report.report_name, added);

				let hidden_set = new Set(new_hidden);
				report.columns = all_cols.filter(function (col) {
					return !hidden_set.has(col.fieldname);
				});
				report.render_datatable();
				d.hide();
			},
			secondary_action_label: add_col_item ? __("Add Column") : undefined,
			secondary_action: add_col_item ? function () {
				d.hide();
				add_col_item.action();
			} : undefined,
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
				this._rrs_orig_render_datatable = orig_render;
				let res = orig_render.apply(this, arguments);
				add_columns_button(this);
				restore_added_columns(this);
				return res;
			};

			let orig_refresh = QR.prototype.refresh;
			QR.prototype.refresh = function () {
				let res = orig_refresh.apply(this, arguments);
				add_columns_button(this);
				return res;
			};

			let orig_prepare_columns = QR.prototype.prepare_columns;
			QR.prototype.prepare_columns = function (columns) {
				this._rrs_orig_prepare_columns = orig_prepare_columns;
				let prepared = orig_prepare_columns.apply(this, arguments);
				this._rrs_all_columns = prepared;
				let hidden = new Set(get_hidden_columns(this.report_name));
				if (!hidden.size) return prepared;
				return prepared.filter(function (col) {
					return !hidden.has(col.fieldname);
				});
			};

			let orig_add_custom_column = QR.prototype.add_custom_column;
			if (orig_add_custom_column) {
				QR.prototype.add_custom_column = function (custom_column, custom_data, new_column_data, insert_after_index) {
					let res = orig_add_custom_column.apply(this, arguments);
					try {
						let col_meta = Array.isArray(custom_column) ? custom_column[0] : custom_column;
						if (col_meta && new_column_data && this.report_name) {
							let added = get_added_columns(this.report_name);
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
								set_added_columns(this.report_name, added);
							}
							if (this._rrs_all_columns && !this._rrs_all_columns.some(function (c) { return c.fieldname === col_meta.fieldname; })) {
								this._rrs_all_columns.push(col_meta);
							}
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
			let rpt = frappe.query_report;
			if (rpt.columns && rpt.columns.length && !rpt._rrs_all_columns) {
				rpt._rrs_all_columns = rpt.columns.slice();
				let hidden = new Set(get_hidden_columns(rpt.report_name));
				if (hidden.size) {
					rpt.columns = rpt.columns.filter(function (col) { return !hidden.has(col.fieldname); });
					rpt.render_datatable();
				} else {
					restore_added_columns(rpt);
				}
			}
		}
		if (window.frappe && frappe.model && frappe.model.user_settings && !frappe.model.user_settings.Report && !QR._rrs_fetched_us) {
			QR._rrs_fetched_us = true;
			frappe.model.user_settings.get("Report").then(function (us) {
				frappe.model.user_settings.Report = us || {};
				let rpt = frappe.query_report;
				if (rpt && rpt.columns && rpt.columns.length) {
					let all = rpt._rrs_all_columns || rpt.columns;
					rpt._rrs_all_columns = all.slice();
					let hidden = new Set(get_hidden_columns(rpt.report_name));
					if (hidden.size) {
						rpt.columns = all.filter(function (col) { return !hidden.has(col.fieldname); });
					}
					rpt.render_datatable();
				}
			});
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
		}) ();

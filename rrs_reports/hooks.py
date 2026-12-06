app_name = "rrs_reports"
app_title = "RRS Reports"
app_publisher = "RRS Surgica"
app_description = "Custom Distribution & Management Reports for RRS Surgica"
app_email = "info@rrsurgica.com"
app_license = "mit"

app_home = "/app/rrs-reports"

app_include_js = "/assets/rrs_reports/js/rrs_reports.js?v=20261206e"

before_request = ["rrs_reports.stock_ledger_override.apply_stock_ledger_override"]
before_job = ["rrs_reports.stock_ledger_override.apply_stock_ledger_override"]

override_whitelisted_methods = {
	"frappe.desk.query_report.run": "rrs_reports.stock_ledger_override.run_query_report",
}

add_to_apps_screen = [
	{
		"name": "rrs_reports",
		"logo": "/assets/rrs_reports/icons/desktop_icons/solid/rrs_reports.svg",
		"title": "RRS Reports",
		"route": "/app/rrs-reports",
	}
]

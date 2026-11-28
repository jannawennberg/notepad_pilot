/**
 * jspsych-waiting-tables
 * plugin for a "waiting tables without a notepad" working memory task.
 * A table of diners (smiley faces) order one at a time; after a short
 * retention interval the participant clicks each seat and then clicks
 * the menu item that diner ordered (closed-set report).
 * Created by Janna W. Wennberg, 2026
 */

var waiting_tables_css_added = false;

var jsPsychWaitingTables = (function (jsPsych) {
	const info = {
		name: 'waiting-tables',
		version: '1.0.0',
		data: {},   // jsPsych 8 asks for this field; all trial data is still saved (see end_trial)
		parameters: {
			task_trial_index: {
				type: jsPsych.ParameterType.INT,
				default: null,
				description: 'Global trial index'
			},
			is_practice: {
				type: jsPsych.ParameterType.BOOL,
				default: false,
				description: 'Practice trial?'
			},
			show_feedback: {
				type: jsPsych.ParameterType.BOOL,
				default: true,
				description: 'Show the correct orders after the report?'
			},
			menu_items: {
				type: jsPsych.ParameterType.STRING,
				array: true,
				default: undefined,
				description: 'Full menu (all items shown as response options)'
			},
			orders: {
				type: jsPsych.ParameterType.STRING,
				array: true,
				default: undefined,
				description: 'What each seat orders: orders[0] = seat 0, orders[1] = seat 1, ... (length = table size)'
			},
			order_sequence: {
				type: jsPsych.ParameterType.INT,
				array: true,
				default: null,
				description: 'Order in which seats place their orders (list of seat numbers). null = clockwise from the top seat'
			},

			// timing
			wait_before_start: {type: jsPsych.ParameterType.INT, default: 1000, description: "Time in ms showing the empty-handed table before the first order"},
			order_time: {type: jsPsych.ParameterType.INT, default: 1500, description: "Time in ms each diner's order is shown"},
			between_orders_time: {type: jsPsych.ParameterType.INT, default: 500, description: "Time in ms between one diner's order and the next"},
			retention_interval: {type: jsPsych.ParameterType.INT, default: 2000, description: "Time in ms between the last order and the report screen"},
			response_time: {type: jsPsych.ParameterType.INT, default: null, description: "Max time in ms for the report screen (null = no limit)"},
			feedback_time: {type: jsPsych.ParameterType.INT, default: 3000, description: "Time in ms feedback is shown (practice only)"},

			// display configuration
			expt_box_height: {type: jsPsych.ParameterType.INT, default: 500, description: "Height of box in px"},
			expt_box_width: {type: jsPsych.ParameterType.INT, default: 700, description: "Width of box in px"},
			table_size: {type: jsPsych.ParameterType.INT, default: 200, description: "Diameter of the table in px"},
			seat_distance: {type: jsPsych.ParameterType.INT, default: 185, description: "Distance in px from table center to each diner"},
			diner_size: {type: jsPsych.ParameterType.INT, default: 50, description: "Width/height of the smiley faces in px"},
			text_size: {type: jsPsych.ParameterType.INT, default: 20, description: "Font size of orders / prompts in px"},
			diner_color: {type: jsPsych.ParameterType.STRING, default: '#FFD43B', description: 'Color of the smiley faces'},
			background_color: {type: jsPsych.ParameterType.STRING, default: '#DDDDDD', description: 'Test box background'},
			table_color: {type: jsPsych.ParameterType.STRING, default: '#3268a8', description: 'Table color'},
			selected_color: {type: jsPsych.ParameterType.STRING, default: '#FFE066', description: 'Highlight color for the selected seat'},

			// notepad
			notepad: {type: jsPsych.ParameterType.BOOL, default: false, description: 'Show a drawing notepad next to the table for the whole trial?'},
			notepad_width: {type: jsPsych.ParameterType.INT, default: 300, description: "Notepad width in px"},
			notepad_height: {type: jsPsych.ParameterType.INT, default: 500, description: "Notepad height in px"},
			notepad_line_width: {type: jsPsych.ParameterType.INT, default: 3, description: "Pen thickness in px"},
		}
	}

	/*
	 * Trial sequence:
	 *  1. [wait_before_start]    Table with diners, no orders yet
	 *  2. For each diner (in order_sequence):
	 *       [order_time]         Diner's order shown next to them
	 *       [between_orders_time] Order removed
	 *  3. [retention_interval]   Table with diners, nothing shown
	 *  4. [response_time]        Report: click a seat, then click a menu item.
	 *                            Answers can be changed. "Done" appears once
	 *                            every seat has an answer.
	 *  5. [feedback_time]        Practice only: correct answers shown
	 */

	class WaitingTablesPlugin {
		constructor(jsPsych) {
			this.jsPsych = jsPsych;
		}

		trial(display_element, trial) {

			const jsPsych = this.jsPsych;

			/* Add CSS for classes just once when
			  plugin is first used:
			--------------------------------*/
			if (!waiting_tables_css_added) {
				var css = `
			#tableBox {
				margin: 0 auto;
				border: 1px solid black;
				position: relative;
			}
			.wtTable {
				position: absolute;
				border-radius: 50%;
				border: 2px solid #3268a8;
			}
			.wtSeat {
				position: absolute;
				text-align: center;
				border-radius: 10px;
				padding: 4px;
				user-select: none;
			}
			.wtSeatClickable {
				cursor: pointer;
				border: 2px dashed #888;
			}
			.wtLabel {
				white-space: nowrap;
				min-height: 1.3em;
				display: flex;
				justify-content: center;
			}

			#wtPrompt {
				margin: 10px;
				min-height: 1.5em;
			}
			#wtMenu {
				visibility: hidden;
				display: grid;
				grid-template-columns: repeat(4, 1fr);
				gap: 8px;
				max-width: 600px;
				margin: 10px auto;
			}
			.wtMenuButton {
				font-size: 16px;
				padding: 8px 10px;
				cursor: pointer;
			}
			`;
				var styleSheet = document.createElement("style");
				styleSheet.type = "text/css";
				styleSheet.innerText = css;
				document.head.appendChild(styleSheet);
				waiting_tables_css_added = true;
			}

			// A simple smiley face drawn with SVG (edit here to change the diners' look)
			var smiley_svg = function (size, color) {
				return `<svg width="${size}" height="${size}" viewBox="0 0 100 100">
							<circle cx="50" cy="50" r="46" fill="${color}" stroke="black" stroke-width="4"/>
							<circle cx="35" cy="40" r="6" fill="black"/>
							<circle cx="65" cy="40" r="6" fill="black"/>
							<path d="M 30 62 Q 50 80 70 62" fill="none" stroke="black" stroke-width="5" stroke-linecap="round"/>
						</svg>`;
			};

			// ---- Configuring trial ----
			const n_seats = trial.orders.length;

			// order in which diners speak (default: clockwise from the top)
			var order_sequence = trial.order_sequence;
			if (order_sequence === null) {
				order_sequence = [];
				for (let s = 0; s < n_seats; s++) order_sequence.push(s);
			}

			// response storage: one entry per seat
			var responses = new Array(n_seats).fill(null);   // item clicked for each seat
			var response_rts = new Array(n_seats).fill(null); // time (ms from report onset) of last answer for each seat
			var n_changes = new Array(n_seats).fill(0);      // how many times each seat's answer was set
			var click_log = [];                              // every click, in order
			var selected_seat = null;
			var response_start = null;
			var response_deadline = null;
			var trial_ended = false;
			var report_rt = null;                            // time from report onset to Done (or timeout)

			// Build display box
			var width = trial.expt_box_width;
			var height = trial.expt_box_height;
			var center_w = width / 2;
			var center_h = height / 2;

			// declaring overall box html
			var html = `<div id="tableBox" style="
						width:${width}px;
						height:${height}px; background-color:${trial.background_color}">`;

			// the table (a circle in the middle)
			html += `<div class="wtTable" style="
						width:${trial.table_size}px; height:${trial.table_size}px;
						left:${center_w - trial.table_size / 2}px; top:${center_h - trial.table_size / 2}px;
						background-color:${trial.table_color}"></div>`;

			// the diners, evenly spaced around the table, seat 0 at the top
			const seat_width = 120;
			for (let s = 0; s < n_seats; s++) {
				const angle = -Math.PI / 2 + s * 2 * Math.PI / n_seats;
				const x = center_w + trial.seat_distance * Math.cos(angle);
				const y = center_h + trial.seat_distance * Math.sin(angle);
				html += `<div id="wtSeat${s}" class="wtSeat" data-seat="${s}" style="
							width:${seat_width}px;
							left:${x - seat_width / 2}px; top:${y - trial.diner_size * 0.6}px;">
							<div style="line-height:0;">${smiley_svg(trial.diner_size, trial.diner_color)}</div>
							<div id="wtLabel${s}" class="wtLabel" style="font-size:${trial.text_size}px;"></div>
						</div>`;
			}
			html += `</div>`;

			// prompt + menu buttons (same order as trial.menu_items).
			// The menu is hidden until the report screen, but takes up
			// space from the start so the table doesn't jump around.
			html += `<div id="wtPrompt" style="font-size:${trial.text_size}px;"></div>`;
			html += `<div id="wtMenu">`;
			for (let m = 0; m < trial.menu_items.length; m++) {
				html += `<button class="jspsych-btn wtMenuButton" data-item="${m}" disabled>${trial.menu_items[m]}</button>`;
			}
			html += `</div>`;
			html += `<div id="wtDoneDiv" style="margin:10px; min-height:40px;"></div>`;

			display_element.innerHTML = html;


			// ---- NOTEPAD (only if trial.notepad is true) ----
			// A canvas next to the table that participants can draw/write on
			// with the mouse for the whole trial (orders, delay and report).
			// It's a fresh, blank canvas every trial. Each stroke is saved as a
			// list of [x, y, t] points (t = ms from the start of the trial).
			const trial_start_time = performance.now();
			var notepad_strokes = [];   // every stroke drawn this trial
			if (trial.notepad) {
				// put the table box and the notepad side by side
				const table_box = document.getElementById('tableBox');
				const row = document.createElement('div');
				row.style.cssText = 'display:flex; justify-content:center; align-items:flex-end; gap:20px;';
				table_box.parentNode.insertBefore(row, table_box);
				table_box.style.margin = '0';
				row.appendChild(table_box);

				const pad = document.createElement('div');
				pad.innerHTML = `
					<div style="font-size:${trial.text_size}px; margin-bottom:4px;">Notepad
					</div>
					<canvas id="wtNotepad" width="${trial.notepad_width}" height="${trial.notepad_height}"
						style="display:block; background:#FFFDE7; border:1px solid black; cursor:crosshair; touch-action:none;"></canvas>`;
				row.appendChild(pad);

				const canvas = document.getElementById('wtNotepad');
				const ctx = canvas.getContext('2d');
				ctx.lineWidth = trial.notepad_line_width;
				ctx.lineCap = 'round';
				ctx.lineJoin = 'round';
				ctx.strokeStyle = 'black';
				var current_stroke = null;

				// mouse position on the canvas + time
				var pad_point = function (e) {
					const rect = canvas.getBoundingClientRect();
					return [Math.round(e.clientX - rect.left),
					        Math.round(e.clientY - rect.top),
					        Math.round(performance.now() - trial_start_time)];
				};

				canvas.addEventListener('pointerdown', function (e) {
					if (trial_ended) return;   // no drawing once the trial is over
					canvas.setPointerCapture(e.pointerId);
					const pt = pad_point(e);
					current_stroke = [pt];
					ctx.beginPath();
					ctx.moveTo(pt[0], pt[1]);
					ctx.lineTo(pt[0], pt[1]);   // so a single click makes a dot
					ctx.stroke();
				});
				canvas.addEventListener('pointermove', function (e) {
					if (current_stroke === null) return;
					const pt = pad_point(e);
					current_stroke.push(pt);
					ctx.lineTo(pt[0], pt[1]);
					ctx.stroke();
				});
				var end_stroke = function () {
					if (current_stroke === null) return;
					notepad_strokes.push(current_stroke);
					current_stroke = null;
				};
				canvas.addEventListener('pointerup', end_stroke);
				canvas.addEventListener('pointercancel', end_stroke);

			}

			// helper to set the text under a diner
			var set_label = function (seat, text, color) {
				const label = document.getElementById('wtLabel' + seat);
				label.innerHTML = text;
				label.style.color = color || 'black';
			};

			// Start the trial
			setTimeout(function () { show_order(0); }, trial.wait_before_start);

			// --- #1: ORDERS (one diner at a time) -----
			var show_order = function (k) {
				const seat = order_sequence[k];
				set_label(seat, trial.orders[seat]);
				setTimeout(function () { hide_order(k); }, trial.order_time);
			};

			var hide_order = function (k) {
				const seat = order_sequence[k];
				set_label(seat, '');
				if (k + 1 < order_sequence.length) {
					setTimeout(function () { show_order(k + 1); }, trial.between_orders_time);
				} else {
					// --- #2: RETENTION INTERVAL -----
					setTimeout(show_report, trial.retention_interval);
				}
			};

			// --- #3: REPORT (click seat, then click menu item) -----
			var show_report = function () {
				document.getElementById('wtPrompt').innerHTML =
					'Click a diner, then click what they ordered.';

				// make seats clickable
				for (let s = 0; s < n_seats; s++) {
					const seat_div = document.getElementById('wtSeat' + s);
					seat_div.classList.add('wtSeatClickable');
					set_label(s, '?', '#888');
					seat_div.addEventListener('click', function () { select_seat(s); });
				}

				// show the menu buttons
				document.getElementById('wtMenu').style.visibility = 'visible';
				document.querySelectorAll('.wtMenuButton').forEach(function (btn) {
					btn.addEventListener('click', function () {
						choose_item(trial.menu_items[parseInt(btn.dataset.item)]);
					});
				});

				response_start = performance.now();
				if (trial.response_time !== null) {
					response_deadline = setTimeout(end_response_window, trial.response_time);
				}
			};

			var select_seat = function (s) {
				if (trial_ended) return;
				// un-highlight the old seat, highlight the new one
				if (selected_seat !== null) {
					document.getElementById('wtSeat' + selected_seat).style.backgroundColor = 'transparent';
				}
				selected_seat = s;
				document.getElementById('wtSeat' + s).style.backgroundColor = trial.selected_color;
				document.querySelectorAll('.wtMenuButton').forEach(function (btn) { btn.disabled = false; });

				click_log.push({type: 'seat', seat: s, t: Math.round(performance.now() - response_start)});
			};

			var choose_item = function (item) {
				if (trial_ended || selected_seat === null) return;
				const s = selected_seat;
				const t = Math.round(performance.now() - response_start);
				responses[s] = item;
				response_rts[s] = t;
				n_changes[s]++;
				click_log.push({type: 'item', seat: s, item: item, t: t});
				set_label(s, item);
				console.log("Seat:", s, "Response:", item, "Correct:", item === trial.orders[s]);

				// deselect the seat so the next click has to be a seat
				document.getElementById('wtSeat' + s).style.backgroundColor = 'transparent';
				selected_seat = null;
				document.querySelectorAll('.wtMenuButton').forEach(function (btn) { btn.disabled = true; });

				// once every seat has an answer, show the Done button
				if (!responses.includes(null) && !document.getElementById('wtDoneButton')) {
					document.getElementById('wtDoneDiv').innerHTML =
						'<button id="wtDoneButton" class="jspsych-btn">Done</button>';
					document.getElementById('wtDoneButton').addEventListener('click', end_response_window);
				}
			};

			// --- END THE TRIAL -----
			var end_response_window = function () {
				if (trial_ended) return;
				trial_ended = true;
				report_rt = Math.round(performance.now() - response_start);
				clearTimeout(response_deadline);
				document.getElementById('wtPrompt').innerHTML = '';
				document.getElementById('wtMenu').style.visibility = 'hidden';
				document.getElementById('wtDoneDiv').innerHTML = '';
				for (let s = 0; s < n_seats; s++) {
					const seat_div = document.getElementById('wtSeat' + s);
					seat_div.classList.remove('wtSeatClickable');
					seat_div.style.backgroundColor = 'transparent';
				}

				if (trial.show_feedback) {
					show_feedback();
				} else {
					end_trial();
				}
			};

			// show feedback, if applicable: correct order under each diner
			var show_feedback = function () {
				var n_right = 0;
				for (let s = 0; s < n_seats; s++) {
					if (responses[s] === trial.orders[s]) {
						n_right++;
						set_label(s, '✓ ' + trial.orders[s], 'green');
					} else {
						set_label(s, '✗ ' + trial.orders[s], 'red');
					}
				}
				document.getElementById('wtPrompt').innerHTML =
					`You got ${n_right} of ${n_seats} orders right.`;
				setTimeout(end_trial, trial.feedback_time);
			};

			/* End trial and record information:
			-------------------------------- */
			var end_trial = function () {
				// per-seat correctness
				const seat_correct = [];
				for (let s = 0; s < n_seats; s++) {
					seat_correct.push(responses[s] === trial.orders[s]);
				}
				const n_correct = seat_correct.filter(Boolean).length;

				// position in the ordering sequence for each seat (0 = ordered first)
				const seat_order_position = [];
				for (let s = 0; s < n_seats; s++) {
					seat_order_position.push(order_sequence.indexOf(s));
				}

				// order in which seats were first answered (list of seat numbers)
				const seat_response_order = [];
				click_log.forEach(function (c) {
					if (c.type === 'item' && !seat_response_order.includes(c.seat)) {
						seat_response_order.push(c.seat);
					}
				});

				const trial_data = {
					task_type: "waiting-tables",
					is_practice: trial.is_practice,
					show_feedback: trial.show_feedback,
					task_trial_index: trial.task_trial_index,
					set_size: n_seats,

					wait_before_start: trial.wait_before_start,
					order_time: trial.order_time,
					between_orders_time: trial.between_orders_time,
					retention_interval: trial.retention_interval,
					max_response_time: trial.response_time,

					// one entry per seat (seat 0 = top, then clockwise)
					orders: trial.orders,
					order_sequence: order_sequence,
					seat_order_position: seat_order_position,
					responses: responses,
					seat_correct: seat_correct,
					seat_rt: response_rts,
					seat_n_changes: n_changes,
					seat_response_order: seat_response_order,

					notepad: trial.notepad,
					notepad_strokes: notepad_strokes, // list of strokes, each a list of [x, y, t]
					notepad_n_strokes: notepad_strokes.length,
					report_onset: response_start === null ? null : Math.round(response_start - trial_start_time), // ms from trial start
					notepad_png: trial.notepad ? document.getElementById('wtNotepad').toDataURL('image/png') : null, // image as base64 text

					n_correct: n_correct,
					prop_correct: n_correct / n_seats,
					report_rt: report_rt,
					timed_out: responses.includes(null),
					click_log: click_log,
				};

				display_element.innerHTML = '';
				jsPsych.finishTrial(trial_data);
			};

		};

	}
	WaitingTablesPlugin.info = info;
	return WaitingTablesPlugin;
})(jsPsychModule);

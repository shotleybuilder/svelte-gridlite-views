<script lang="ts">
	import { createEventDispatcher, tick } from 'svelte';
	import type { ViewStoreBundle, ViewConfig } from '../types.js';
	import { focusOnMount, trapTab, uid } from './focus.js';

	export let viewStore: ViewStoreBundle;
	export let open = false;
	export let config: ViewConfig;
	export let originalQuery: string | undefined = undefined;

	$: ({ actions, error: storeError } = viewStore);

	// Ids unique per instance, so two mounted modals don't collide
	const ids = {
		title: uid('svgv-save-title'),
		name: uid('svgv-save-name'),
		description: uid('svgv-save-description')
	};

	let panel: HTMLElement | undefined;
	let returnFocus: HTMLElement | null = null;

	const dispatch = createEventDispatcher<{ save: { id: string; name: string } }>();

	let name = '';
	let description = '';
	let saving = false;
	let error = '';

	// Reset the form, and remember where focus was, each time it opens;
	// give focus back when it closes.
	let wasOpen = false;
	$: if (open !== wasOpen) {
		wasOpen = open;
		if (open) {
			name = '';
			description = '';
			error = '';
			returnFocus = document.activeElement as HTMLElement | null;
		} else {
			const target = returnFocus;
			returnFocus = null;
			tick().then(() => target?.focus());
		}
	}

	// Count config items
	$: filterCount = config.filters.length;
	$: hasSorting = config.sorting.length > 0;
	$: columnCount =
		Object.values(config.columnVisibility).filter(Boolean).length || config.columnOrder.length;

	async function handleSave() {
		if (saving || $storeError) return;
		saving = true;
		error = '';
		try {
			await save();
		} finally {
			saving = false;
		}
	}

	async function save() {
		if (!name.trim()) {
			error = 'Name is required';
			return;
		}

		if (name.length > 100) {
			error = 'Name must be 100 characters or less';
			return;
		}

		const nameExists = await actions.nameExists(name.trim());
		if (nameExists) {
			error = `View "${name.trim()}" already exists. Please choose a different name.`;
			return;
		}

		const stats = await actions.getStorageStats();
		if (stats.count >= stats.limit) {
			error = `Storage limit reached (${stats.limit} views). Please delete unused views.`;
			return;
		}

		try {
			const savedView = await actions.save({
				name: name.trim(),
				description: description.trim() || undefined,
				config,
				originalQuery
			});
			dispatch('save', { id: savedView.id, name: savedView.name });
			open = false;
		} catch (err) {
			// The store's message says what was refused (limit, duplicate, length)
			error = err instanceof Error ? err.message : 'Failed to save view. Please try again.';
		}
	}

	function handleCancel() {
		if (saving) return;
		open = false;
	}

	// Keys and outside clicks are handled at the window while open, so they
	// work wherever focus is and no div carries a handler.
	function handleKeydown(e: KeyboardEvent) {
		if (!open) return;
		if (e.key === 'Escape') {
			e.preventDefault();
			handleCancel();
		} else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
			e.preventDefault();
			handleSave();
		} else if (panel) {
			trapTab(e, panel);
		}
	}

	function handleMousedown(e: MouseEvent) {
		if (open && panel && !panel.contains(e.target as Node)) handleCancel();
	}
</script>

<svelte:window on:keydown={handleKeydown} on:mousedown={handleMousedown} />

{#if open}
	<div class="svm-backdrop">
		<div
			bind:this={panel}
			class="svm-panel"
			role="dialog"
			aria-modal="true"
			aria-labelledby={ids.title}
			tabindex="-1"
		>
			<!-- Header -->
			<div class="svm-header">
				<h2 id={ids.title} class="svm-title">Save View</h2>
			</div>

			<!-- Body -->
			<div class="svm-body">
				<!-- Name Input -->
				<div class="svm-field">
					<label for={ids.name} class="svm-label">
						Name <span class="svm-required">*</span>
					</label>
					<input
						id={ids.name}
						type="text"
						bind:value={name}
						placeholder="e.g., High-value HSE cases 2024"
						maxlength="100"
						class="svm-input"
						class:svm-invalid={error && !name.trim()}
						use:focusOnMount
					/>
					<p class="svm-hint">{name.length}/100 characters</p>
				</div>

				<!-- Description Input -->
				<div class="svm-field">
					<label for={ids.description} class="svm-label"> Description (optional) </label>
					<textarea
						id={ids.description}
						bind:value={description}
						placeholder="Brief description of this view..."
						maxlength="500"
						rows="3"
						class="svm-input svm-textarea"
					></textarea>
					<p class="svm-hint">{description.length}/500 characters</p>
				</div>

				<!-- What's being saved -->
				<div class="svm-summary">
					<p class="svm-summary-title">This view includes:</p>
					<ul class="svm-summary-list">
						{#if filterCount > 0}
							<li class="svm-summary-item">
								<svg class="svm-tick" fill="none" stroke="currentColor" viewBox="0 0 24 24">
									<path
										stroke-linecap="round"
										stroke-linejoin="round"
										stroke-width="2"
										d="M5 13l4 4L19 7"
									/>
								</svg>
								{filterCount} active {filterCount === 1 ? 'filter' : 'filters'}
							</li>
						{/if}
						{#if hasSorting}
							<li class="svm-summary-item">
								<svg class="svm-tick" fill="none" stroke="currentColor" viewBox="0 0 24 24">
									<path
										stroke-linecap="round"
										stroke-linejoin="round"
										stroke-width="2"
										d="M5 13l4 4L19 7"
									/>
								</svg>
								{config.sorting.length} sort {config.sorting.length === 1 ? 'rule' : 'rules'}
							</li>
						{/if}
						{#if columnCount > 0}
							<li class="svm-summary-item">
								<svg class="svm-tick" fill="none" stroke="currentColor" viewBox="0 0 24 24">
									<path
										stroke-linecap="round"
										stroke-linejoin="round"
										stroke-width="2"
										d="M5 13l4 4L19 7"
									/>
								</svg>
								{columnCount} visible {columnCount === 1 ? 'column' : 'columns'}
							</li>
						{/if}
						<li class="svm-summary-item">
							<svg class="svm-tick" fill="none" stroke="currentColor" viewBox="0 0 24 24">
								<path
									stroke-linecap="round"
									stroke-linejoin="round"
									stroke-width="2"
									d="M5 13l4 4L19 7"
								/>
							</svg>
							Column widths and page size
						</li>
					</ul>
				</div>

				<!-- Error Message -->
				{#if $storeError}
					<div class="svm-error" role="alert">
						<p class="svm-error-text">Saved views are unavailable: {$storeError.message}</p>
					</div>
				{:else if error}
					<div class="svm-error">
						<p class="svm-error-text" role="alert">{error}</p>
					</div>
				{/if}
			</div>

			<!-- Footer -->
			<div class="svm-footer">
				<button type="button" on:click={handleCancel} disabled={saving} class="svm-btn">
					Cancel
				</button>
				<button
					type="button"
					on:click={handleSave}
					disabled={saving || !name.trim() || !!$storeError}
					class="svm-btn svm-btn-primary"
				>
					{#if saving}
						<svg class="svm-icon svm-spin" fill="none" viewBox="0 0 24 24">
							<circle
								class="svm-spin-track"
								cx="12"
								cy="12"
								r="10"
								stroke="currentColor"
								stroke-width="4"
							/>
							<path
								class="svm-spin-head"
								fill="currentColor"
								d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
							/>
						</svg>
						Saving...
					{:else}
						<svg class="svm-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4"
							/>
						</svg>
						Save View
					{/if}
				</button>
			</div>

			<!-- Keyboard shortcuts hint -->
			<div class="svm-tip">
				<p class="svm-tip-text">
					Tip: Press <kbd class="svm-kbd">Esc</kbd>
					to cancel,
					<kbd class="svm-kbd">Ctrl</kbd>
					+
					<kbd class="svm-kbd">Enter</kbd>
					to save
				</p>
			</div>
		</div>
	</div>
{/if}

<style>
	/* Colours read svelte-gridlite-kit's --gl-* tokens (#5); the fallbacks
	   are the 0.2 look, so a light app that sets none sees no change. */
	.svm-backdrop {
		position: fixed;
		inset: 0;
		z-index: 50;
		display: flex;
		align-items: center;
		justify-content: center;
		background: rgb(0 0 0 / 0.5);
	}

	.svm-panel {
		width: 100%;
		max-width: 28rem;
		margin: 0 1rem;
		background: var(--gl-bg, #ffffff);
		color: var(--gl-text, #111827);
		border-radius: 0.5rem;
		box-shadow:
			0 20px 25px -5px rgb(0 0 0 / 0.1),
			0 8px 10px -6px rgb(0 0 0 / 0.1);
		font-size: 0.875rem;
		line-height: 1.25rem;
	}

	.svm-panel:focus {
		outline: none;
	}

	.svm-header {
		padding: 1rem 1.5rem;
		border-bottom: 1px solid var(--gl-border, #e5e7eb);
	}

	.svm-title {
		margin: 0;
		font-size: 1.25rem;
		line-height: 1.75rem;
		font-weight: 600;
		color: var(--gl-text, #111827);
	}

	.svm-body {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		padding: 1rem 1.5rem;
	}

	.svm-label {
		display: block;
		margin-bottom: 0.25rem;
		font-weight: 500;
		color: var(--gl-text-secondary, #374151);
	}

	.svm-required {
		color: var(--gl-danger, #ef4444);
	}

	.svm-input {
		box-sizing: border-box;
		width: 100%;
		padding: 0.5rem 0.75rem;
		font: inherit;
		color: var(--gl-text, #111827);
		background: var(--gl-bg, #ffffff);
		border: 1px solid var(--gl-border-strong, #d1d5db);
		border-radius: 0.375rem;
	}

	.svm-input::placeholder {
		color: var(--gl-text-subtle, #9ca3af);
	}

	.svm-textarea {
		resize: none;
	}

	.svm-input.svm-invalid {
		border-color: var(--gl-danger, #ef4444);
	}

	.svm-input:focus,
	.svm-btn:focus-visible {
		outline: none;
		box-shadow: 0 0 0 2px var(--gl-accent, #6366f1);
	}

	.svm-hint {
		margin: 0.25rem 0 0;
		font-size: 0.75rem;
		line-height: 1rem;
		color: var(--gl-text-muted, #6b7280);
	}

	.svm-summary {
		padding: 1rem;
		background: var(--gl-bg-subtle, #f9fafb);
		border-radius: 0.375rem;
	}

	.svm-summary-title {
		margin: 0 0 0.5rem;
		font-weight: 500;
		color: var(--gl-text-secondary, #374151);
	}

	.svm-summary-list {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		margin: 0;
		padding: 0;
		list-style: none;
		color: var(--gl-text-secondary, #4b5563);
	}

	.svm-summary-item {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	.svm-icon,
	.svm-tick {
		flex-shrink: 0;
		width: 1rem;
		height: 1rem;
	}

	.svm-tick {
		color: var(--gl-success, #16a34a);
	}

	.svm-error {
		padding: 0.75rem;
		background: var(--gl-danger-soft, #fef2f2);
		border: 1px solid var(--gl-danger-border, #fecaca);
		border-radius: 0.375rem;
	}

	.svm-error-text {
		margin: 0;
		color: var(--gl-danger, #991b1b);
	}

	.svm-footer {
		display: flex;
		justify-content: flex-end;
		gap: 0.75rem;
		padding: 1rem 1.5rem;
		border-top: 1px solid var(--gl-border, #e5e7eb);
	}

	.svm-btn {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.5rem 1rem;
		font: inherit;
		font-weight: 500;
		color: var(--gl-text-secondary, #374151);
		background: var(--gl-bg, #ffffff);
		border: 1px solid var(--gl-border-strong, #d1d5db);
		border-radius: 0.375rem;
		cursor: pointer;
	}

	.svm-btn:hover:not(:disabled) {
		background: var(--gl-bg-subtle, #f9fafb);
	}

	.svm-btn:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}

	.svm-btn-primary {
		color: var(--gl-on-accent, #ffffff);
		background: var(--gl-accent, #4f46e5);
		border-color: transparent;
	}

	.svm-btn-primary:hover:not(:disabled) {
		background: var(--gl-accent-hover, #4338ca);
	}

	.svm-spin {
		animation: svm-spin 1s linear infinite;
	}

	.svm-spin-track {
		opacity: 0.25;
	}

	.svm-spin-head {
		opacity: 0.75;
	}

	@keyframes svm-spin {
		to {
			transform: rotate(360deg);
		}
	}

	.svm-tip {
		padding: 0 1.5rem 0.75rem;
	}

	.svm-tip-text {
		margin: 0;
		font-size: 0.75rem;
		line-height: 1rem;
		color: var(--gl-text-muted, #6b7280);
	}

	.svm-kbd {
		padding: 0.125rem 0.25rem;
		font-family: inherit;
		font-size: 0.75rem;
		background: var(--gl-bg-muted, #f3f4f6);
		border: 1px solid var(--gl-border-strong, #d1d5db);
		border-radius: 0.25rem;
	}
</style>

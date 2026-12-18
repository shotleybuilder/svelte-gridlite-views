<script>
	import { resolve } from '$app/paths';
</script>

<div class="min-h-screen bg-gray-50 flex items-center justify-center p-8">
	<div class="max-w-2xl text-center">
		<h1 class="text-4xl font-bold text-gray-900 mb-4">svelte-gridlite-views</h1>
		<p class="text-lg text-gray-600 mb-8">
			Save and restore table view configurations with PGLite persistence
		</p>

		<div class="flex gap-4 justify-center">
			<a
				href={resolve('/demo')}
				class="inline-flex items-center gap-2 px-6 py-3 text-sm font-medium text-white bg-indigo-600 rounded-md hover:bg-indigo-700"
			>
				View Demo
			</a>
			<a
				href="https://github.com/shotleybuilder/svelte-gridlite-views"
				target="_blank"
				rel="noopener noreferrer"
				class="inline-flex items-center gap-2 px-6 py-3 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50"
			>
				GitHub
			</a>
		</div>
	</div>
</div>

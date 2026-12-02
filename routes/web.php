<?php

use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    return view('welcome');
})->name('home');

Route::view('/sandbox-demo', 'welcome');
Route::view('/catalog', 'welcome');
Route::view('/checkout/{reference}', 'welcome');
Route::view('/receipt/{reference}', 'welcome');
Route::view('/verify/detail/{query?}', 'welcome');
Route::view('/verify/{query?}', 'welcome');

Route::view('/merchant/{page}', 'welcome')
    ->whereIn('page', ['login', 'register', 'dashboard', 'products', 'transactions', 'settlement', 'audit']);
Route::view('/merchant/audit/payload/{reference}', 'welcome');
Route::view('/merchant-portal', 'welcome');
Route::view('/merchant-portal/{page}', 'welcome')
    ->whereIn('page', ['settlement', 'products', 'transactions', 'audit']);

Route::view('/customer/{page}', 'welcome')
    ->whereIn('page', ['login', 'register', 'dashboard']);
Route::view('/customer/audit/{reference}', 'welcome');

Route::view('/admin', 'welcome');
Route::view('/admin/dashboard', 'welcome');

<?php

use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    return view('welcome');
})->name('home');

Route::view('/merchant/{page}', 'welcome')
    ->whereIn('page', ['login', 'register', 'dashboard', 'products', 'transactions', 'settlement', 'audit']);

Route::view('/customer/{page}', 'welcome')
    ->whereIn('page', ['login', 'register', 'dashboard']);

Route::view('/customer/audit/{reference}', 'welcome');

Route::view('/catalog', 'welcome');
Route::view('/checkout/{reference}', 'welcome');
Route::view('/receipt/{reference}', 'welcome');
Route::view('/verify/{query?}', 'welcome');
